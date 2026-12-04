/* OpenSees Studio — post-processing extras: hinge M–θp loops, hysteretic energy, Park–Ang damage index,
   strong-column/weak-beam check, global energy, HTML report and WebM animation export. */
(function (G) {
  const OS = G.OS, h = OS.h, $ = OS.$;
  const A = () => OS.App, P = () => OS.Post, D = new Proxy({}, { get: (_, k) => OS.Dlg[k] });
  const X = OS.PostX = {};

  // per-hinge summary from the recorded history: θp max, hysteretic energy ∮M dθp, Park–Ang DI = θp,max/θpu + β·Eh/(My·θpu)
  X.hingeSummary = (r, hg, beta = 0.05) => {
    const hh = r && r.mon && r.mon.hingeHist; if (!hh) return null;
    return hg.map((g, i) => {
      let E = 0, tmax = 0, My = 0;
      for (let k = 1; k < hh.tp.length; k++) { const t0 = hh.tp[k - 1][i], t1 = hh.tp[k][i], m0 = hh.M[k - 1][i], m1 = hh.M[k][i]; E += (t1 - t0) * (m0 + m1) / 2; tmax = Math.max(tmax, Math.abs(t1)); My = Math.max(My, Math.abs(m1)); }
      const tpu = (g.ac && g.ac.b) || 0.05, DI = tmax / tpu + beta * Math.abs(E) / Math.max(1e-9, My * tpu);
      return { i, ele: g.ele, end: g.end, kind: g.kind, tmax, E: Math.abs(E), My, DI, lv: OS.Hinge.classify(tmax, g.ac) };
    });
  };
  // D6 damage heatmap: per story and recorded sample, the largest hinge demand ratio θp / θCP (ASCE 41 CP acceptance of each
  // hinge; 0.03 rad when the hinge has none — program default, verify). A hinge belongs to the story whose elevation equals the
  // top of its frame (columns: story above the column; beams: their floor). Values ≥ 1 mean at least one hinge past CP.
  X.damageMap = (R, r) => {
    const hh = r && r.mon && r.mon.hingeHist, hg = R && R.model && R.model.hinges; if (!hh || !hg || !hg.length) return null;
    const st = (R.model.stories || []).slice().sort((a, b) => a.z - b.z), top = st.length ? st[st.length - 1].z : 0; if (st.length < 2) return null;
    const xyz = {}; (R.model.nodes || []).forEach(n => { if (Array.isArray(n)) xyz[n[0]] = n[3]; else xyz[n.tag] = n.z; });
    const fr = {}; (R.model.frames || []).forEach(f => { fr[f.tag] = f; });
    const tol = 1e-3 * Math.max(1, Math.abs(top)), stOf = hg.map(g => { const f = fr[g.ele]; if (!f) return -1; const z = Math.max(xyz[f.i] ?? -1e9, xyz[f.j] ?? -1e9);
      for (let k = 1; k < st.length; k++) if (st[k].z >= z - tol) return k - 1; return -1; });
    const cap = hg.map(g => (g.ac && g.ac.CP > 0) ? g.ac.CP : 0.03), lvOrder = OS.Hinge ? OS.Hinge.levels.map(l => l[0]) : ['A'];
    const ns = st.length - 1, xs = (r.mon.x || []), t = hh.i.map(i => xs[i] ?? i), v = [], lv = [];
    hh.tp.forEach(row => { const a = new Array(ns).fill(0), L = new Array(ns).fill(0);
      row.forEach((tp, j) => { const k = stOf[j]; if (k < 0) return; a[k] = Math.max(a[k], Math.abs(tp) / cap[j]);
        if (OS.Hinge) L[k] = Math.max(L[k], lvOrder.indexOf(OS.Hinge.classify(tp, hg[j].ac))); });
      v.push(a); lv.push(L.map(i => lvOrder[Math.max(0, i)])); });
    const count = new Array(ns).fill(0); stOf.forEach(k => { if (k >= 0) count[k]++; });
    return { stories: st.slice(1).map(s => s.name), z: st.slice(1).map(s => s.z), t, v, lv, count, xLabel: /TimeHistory|IDA/.test(r.caseType || '') ? 'Time (s)' : 'Control displacement (m)' };
  };
  // colour for a demand ratio: white → yellow (0.5) → orange (1 = CP) → dark red (≥ 1.5)
  X.dmgColor = (q) => { const stops = [[0, [255, 255, 255]], [0.25, [254, 240, 160]], [0.6, [253, 174, 97]], [1, [215, 48, 39]], [1.5, [103, 0, 13]]];
    q = Math.max(0, Math.min(1.5, q || 0)); for (let k = 1; k < stops.length; k++) if (q <= stops[k][0]) { const [q0, c0] = stops[k - 1], [q1, c1] = stops[k], f = (q - q0) / (q1 - q0);
      return `rgb(${c0.map((c, i) => Math.round(c + f * (c1[i] - c))).join(',')})`; } return 'rgb(103,0,13)'; };
  X.damageDialog = () => {
    const R = P().R; if (!R) return OS.say('No results loaded.');
    const keys = Object.keys(R.cases).filter(k => R.cases[k].mon && R.cases[k].mon.hingeHist); if (!keys.length) return OS.say('Damage maps need a nonlinear case (pushover / NLTHA) with plastic hinges.');
    const o = { key: keys.includes(P().st && P().st.key) ? P().st.key : keys[0] }, cv = h('canvas', { width: 820, height: 420, style: 'width:100%;background:#fff;border:1px solid #ccd' }), note = h('div', { class: 'note' });
    const draw = () => { const dm = X.damageMap(R, R.cases[o.key]); const g = cv.getContext('2d'); g.clearRect(0, 0, cv.width, cv.height); if (!dm) { note.textContent = 'No hinges with a story assignment in this case.'; return; }
      const L = 70, T = 14, W = cv.width - L - 90, H = cv.height - T - 46, n = dm.t.length, ns = dm.stories.length, cw = W / n, ch = H / ns;
      for (let i = 0; i < n; i++) for (let k = 0; k < ns; k++) { g.fillStyle = X.dmgColor(dm.v[i][k]); g.fillRect(L + i * cw, T + (ns - 1 - k) * ch, Math.ceil(cw), Math.ceil(ch)); }
      g.strokeStyle = '#889'; g.strokeRect(L, T, W, H); g.fillStyle = '#223'; g.font = '11px sans-serif'; g.textAlign = 'right'; g.textBaseline = 'middle';
      const every = Math.max(1, Math.ceil(ns / 20)); dm.stories.forEach((s, k) => { if (k % every === 0) g.fillText(s, L - 4, T + (ns - 1 - k + 0.5) * ch); });
      g.textAlign = 'center'; g.textBaseline = 'top'; for (let q = 0; q <= 5; q++) { const i = Math.min(n - 1, Math.round(q / 5 * (n - 1))); g.fillText(OS.fmt ? OS.fmt(dm.t[i]) : (+dm.t[i]).toFixed(3), L + (i + 0.5) * cw, T + H + 4); }
      g.fillText(dm.xLabel, L + W / 2, T + H + 22);
      for (let q = 0; q <= 30; q++) { g.fillStyle = X.dmgColor(1.5 * (1 - q / 30)); g.fillRect(cv.width - 70, T + q * H / 31, 16, H / 31 + 1); }
      g.fillStyle = '#223'; g.textAlign = 'left'; [[1.5, '≥1.5'], [1, '1.0 CP'], [0.5, '0.5'], [0, '0']].forEach(([q, s]) => g.fillText(s, cv.width - 50, T + (1 - q / 1.5) * H * 30 / 31 - 4));
      const fin = dm.v[n - 1], worst = fin.indexOf(Math.max(...fin));
      note.textContent = `Colour = largest θp/θCP of the hinges in each story (ASCE 41 CP acceptance; 0.03 rad where a hinge has none — verify). Worst story at the end: ${dm.stories[worst]} (${fin[worst].toFixed(2)}, level ${dm.lv[n - 1][worst]}).`; };
    const sel = h('select', { onchange: e => { o.key = e.target.value; draw(); } }, ...keys.map(k => h('option', { value: k, selected: k === o.key ? '' : null }, k)));
    D.open('Damage Heatmap per Story (hinge θp / θCP over time)', h('div', {}, h('div', {}, 'Case ', sel), cv, note, h('div', { class: 'btns' }, h('button', { class: 'btn', onclick: () => OS.Tables.view(['Damage per story over time']) }, 'Table…'))),
      [h('button', { class: 'btn pri', onclick: () => D.close() }, 'Close')], '900px');
    setTimeout(draw, 0);
  };
  // C6: damage per frame object (all hinges of its segments) and per story / building: max Park–Ang DI, total hysteretic energy,
  // residual plastic rotation (last recorded sample); story and global DI as the energy-weighted average of the hinge DIs
  // (DI = Σ Ei·DIi / Σ Ei, Park, Ang & Wen 1987). Story of a member = story of the top of its frame segment (as in the damage map).
  X.memberDamage = (R, r) => {
    const hg = R && R.model && R.model.hinges, hh = r && r.mon && r.mon.hingeHist; if (!hg || !hg.length || !hh) return null;
    const sm = X.hingeSummary(r, hg), fr = {}, xyz = {}, last = hh.tp[hh.tp.length - 1] || [];
    (R.model.frames || []).forEach(f => { fr[f.tag] = f; }); (R.model.nodes || []).forEach(n => { if (Array.isArray(n)) xyz[n[0]] = n[3]; else xyz[n.tag] = n.z; });
    const st = (R.model.stories || []).slice().sort((a, b) => a.z - b.z), tol = 1e-3, stOf = (f) => { const z = Math.max(xyz[f.i] ?? -1e9, xyz[f.j] ?? -1e9); for (let k = 1; k < st.length; k++) if (st[k].z >= z - tol) return st[k].name; return ''; };
    const mem = new Map(), sto = new Map(); let gE = 0, gED = 0;
    sm.forEach((s, i) => { const f = fr[s.ele]; if (!f) return; const id = f.fid || String(s.ele), o = mem.get(id) || { fid: id, kind: f.kind, sec: f.sec, story: stOf(f), n: 0, DI: 0, E: 0, tmax: 0, tres: 0, lv: 'A', ED: 0 };
      o.n++; o.DI = Math.max(o.DI, s.DI); o.E += s.E; o.ED += s.E * s.DI; o.tmax = Math.max(o.tmax, s.tmax); o.tres = Math.max(o.tres, Math.abs(last[i] || 0));
      if (OS.Hinge && OS.Hinge.levels.findIndex(l => l[0] === s.lv) > OS.Hinge.levels.findIndex(l => l[0] === o.lv)) o.lv = s.lv; mem.set(id, o);
      const q = sto.get(o.story) || { story: o.story, E: 0, ED: 0, DImax: 0, n: 0 }; q.E += s.E; q.ED += s.E * s.DI; q.DImax = Math.max(q.DImax, s.DI); q.n++; sto.set(o.story, q); gE += s.E; gED += s.E * s.DI; });
    const stories = st.slice(1).map(x => sto.get(x.name) || { story: x.name, E: 0, ED: 0, DImax: 0, n: 0 }).map(q => Object.assign(q, { DIw: q.E > 0 ? q.ED / q.E : q.DImax, resid: r.residualDrift ? r.residualDrift[q.story] : null }));
    return { members: [...mem.values()], stories, DIg: gE > 0 ? gED / gE : Math.max(0, ...sm.map(s => s.DI)), E: gE };
  };
  X.diLevel = (di) => di < 0.1 ? 'No damage' : di < 0.25 ? 'Slight' : di < 0.4 ? 'Moderate' : di < 1.0 ? 'Severe' : 'Collapse';

  // global hysteretic/strain energy ∫V·du of the base shear against the control (roof) displacement
  X.globalEnergy = (r) => {
    const m = r && r.mon; if (!m || !m.V) return null; const top = P().topStory(), st = m.stories && m.stories[top]; if (!st) return null;
    const d = r.dir === 'Y' ? 1 : 0, u = d ? st.uy : st.ux, e = [0];
    for (let k = 1; k < u.length; k++) e.push(e[k - 1] + (u[k] - u[k - 1]) * (m.V[k][d] + m.V[k - 1][d]) / 2);
    return e;
  };

  // nominal moment of a section at axial load N (compression negative) from the fiber interaction envelope
  X.mnAt = (Mdl, sec, axis, N) => {
    const key = sec.name + axis; X._ic = X._ic || {}; const ic = X._ic[key] || (X._ic[key] = OS.Mat.interaction(Mdl, sec, axis) || []);
    let best = 0; for (let k = 1; k < ic.length; k++) { const [m0, n0] = ic[k - 1], [m1, n1] = ic[k]; if ((n0 - N) * (n1 - N) <= 0 && n1 !== n0) { const t = (N - n0) / (n1 - n0); best = Math.max(best, Math.abs(m0 + t * (m1 - m0))); } }
    return best;
  };
  // strong column / weak beam: ΣMnc ≥ 1.2·ΣMnb per joint and direction (SNI 2847:2019 §18.7.3.2), columns at the axial load of the chosen case
  X.scwb = (caseKey) => {
    const Mdl = A().M, R = P().R, r = R.cases[caseKey] || (R.combos || {})[caseKey]; const out = [];
    const nodeOf = new Map(); Mdl.frames.forEach(f => [f.i, f.j].forEach(id => { const a = nodeOf.get(id) || []; a.push(f); nodeOf.set(id, a); }));
    const P_ = id => { const n = OS.nodeById(Mdl, id); return [n.x, n.y, n.z]; };
    const axial = (f) => { if (!r || !r.forces) return 0; const segs = R.model.frames.filter(x => x.fid === f.id); const F = segs.length && (r.forces.max || r.forces)[segs[0].tag]; return F ? F[0] : 0; };
    nodeOf.forEach((fs, id) => {
      const cols = fs.filter(f => f.kind === 'Column'), bms = fs.filter(f => f.kind === 'Beam'); if (!cols.length || !bms.length) return;
      ['X', 'Y'].forEach((dir, di) => {
        const bd = bms.filter(b => { const a = P_(b.i), c = P_(b.j); return Math.abs(c[di] - a[di]) > 0.9 * Math.hypot(c[0] - a[0], c[1] - a[1]); }); if (!bd.length) return;
        const bendAxis = di === 0 ? [0, 1, 0] : [1, 0, 0]; // beams along X bend about global Y
        let Mb = 0, Mc = 0;
        bd.forEach(b => { const s = Mdl.frameSections.find(x => x.name === b.sec); if (s) Mb += X.mnAt(Mdl, s, 'z', 0); });
        cols.forEach(c => { const s = Mdl.frameSections.find(x => x.name === c.sec); if (!s) return; const ax = OS.frameAxes(P_(c.i), P_(c.j), c.kind, c.angle); const az = Math.abs(ax.z[0] * bendAxis[0] + ax.z[1] * bendAxis[1]); Mc += X.mnAt(Mdl, s, az > 0.7 ? 'z' : 'y', axial(c)); });
        const n = OS.nodeById(Mdl, id); out.push({ node: id, x: n.x, y: n.y, z: n.z, dir, nb: bd.length, nc: cols.length, Mnb: Mb, Mnc: Mc, ratio: Mb ? Mc / Mb : null, ok: Mb ? Mc >= 1.2 * Mb : true });
      });
    });
    return out.sort((a, b) => a.z - b.z || (a.ratio || 9) - (b.ratio || 9));
  };

  // ---------- extra tables ----------
  X.tables = (key, r) => {
    const R = P().R;
    if (key === 'hinges') {
      const sm = X.hingeSummary(r, P().hg); if (!sm) return { head: [], rows: [], note: 'Hinge histories exist only for nonlinear cases (pushover / NLTHA / nonlinear static) with hinges.' };
      return { head: ['Element', 'End', 'Type', 'θp max (rad)', 'Status', 'M max (kNm)', 'Eh (kNm·rad)', 'DI Park-Ang', 'Damage'], rows: sm.map(s => [s.ele, s.end, s.kind, s.tmax, s.lv, s.My, s.E, s.DI, X.diLevel(s.DI)]).sort((a, b) => b[7] - a[7]),
        note: 'DI = θp,max/θpu + β·Eh/(My·θpu), β = 0.05, θpu = b (hinge criteria), My ≈ max |M| in the history. Limits: <0.1 none, <0.25 slight, <0.4 moderate, <1 severe, ≥1 collapse (Park, Ang & Wen 1987).' };
    }
    if (key === 'scwb') {
      const rows = X.scwb(P().st.key); return { head: ['Joint', 'X', 'Y', 'Z', 'Direction', 'n beams', 'n columns', 'ΣMnb', 'ΣMnc', 'ΣMnc/ΣMnb', 'Status'], rows: rows.map(o => [o.node, o.x, o.y, o.z, o.dir, o.nb, o.nc, o.Mnb, o.Mnc, o.ratio ?? '-', o.ok ? 'OK (≥1.2)' : 'NOT OK']),
        note: 'Mn from the fiber interaction diagram (εcu = 0.003, material envelope) — columns at the axial load of the active case, beams at P = 0. ACI 318-19 (SNI 2847:2019) §18.7.3.2: ΣMnc ≥ (6/5)ΣMnb. Slab/flange contribution not included.' };
    }
    if (key === 'energy') {
      const rows = []; Object.entries(R.cases).forEach(([k, c]) => { const e = X.globalEnergy(c); if (e) rows.push([k, c.caseType, e[e.length - 1], Math.max(...e.map(Math.abs))]); });
      return { head: ['Case', 'Type', 'final ∫V·du (kNm)', 'max (kNm)'], rows, note: 'Work of the base shear on the roof displacement; under cyclic/seismic loading the final value ≈ energy dissipated by the structure (viscous damping not included).' };
    }
    return null;
  };

  // ---------- M–θp chart of one hinge ----------
  X.hingeChart = (c) => {
    const R = P().R, r = R.cases[c.key]; const hh = r && r.mon && r.mon.hingeHist; if (!hh) return null; const i = c.hinge;
    const g = P().hg[i] || {}; return { title: `Hinge e${g.ele}-${g.end} — ${c.key}`, xl: 'Rotasi plastis θp (rad)', yl: 'Moment (kNm)', series: [{ name: 'M–θp', x: hh.tp.map(v => v[i]), y: hh.M.map(v => v[i]), color: '#c2255c' }], refs: ['IO', 'LS', 'CP'].map(k => ({ axis: 'x', v: (g.ac || {})[k] || 0, label: k })).filter(x => x.v) };
  };

  // ---------- report ----------
  X.report = async () => {
    const R = P().R, Mdl = A().M; if (!R) return OS.say('Load results first.');
    const esc = (s) => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
    const tbl = (head, rows) => `<table><tr>${head.map(x => `<th>${esc(x)}</th>`).join('')}</tr>${rows.map(r => `<tr>${r.map(v => `<td>${esc(typeof v === 'number' ? OS.fmt(v) : v)}</td>`).join('')}</tr>`).join('')}</table>`;
    const parts = [];
    parts.push(`<h1>Analysis Report — ${esc(Mdl.name || R.meta.name)}</h1><p class="m">Created ${new Date().toLocaleString('en-GB')} · OpenSees ${esc(R.meta.opensees)} · analysis time ${R.meta.runtime} s · W = ${OS.fmt(R.building.W)} kN · H = ${OS.fmt(R.building.H)} m</p>`);
    parts.push('<h2>1. Model</h2>' + tbl(['Story', 'Elevation (m)'], Mdl.stories.slice().sort((a, b) => b.elev - a.elev).map(s => [s.name, s.elev])));
    parts.push('<h3>Material</h3>' + tbl(['Name', 'Type', 'Model', "f'c / fy (MPa)", 'E (MPa)'], Mdl.materials.map(m => [m.name, m.type, m.model, m.fc || m.fy || '-', m.E || '-'])));
    parts.push('<h3>Frame sections</h3>' + tbl(['Name', 'Shape', 'Material', 'Behavior', 'Dimensions (mm)'], Mdl.frameSections.map(s => [s.name, s.shape, s.mat, s.behavior, [s.b, s.h, s.D, s.d, s.bf].filter(Boolean).join(' × ')])));
    parts.push('<h3>Load case</h3>' + tbl(['Name', 'Type', 'Status', 'Message', 'Time (s)'], Object.entries(R.cases).map(([k, c]) => [k, c.caseType, c.ok === false ? 'FAILED' : 'OK', c.msg || '', c.time || ''])));
    const mc = Object.entries(R.cases).find(([, c]) => c.modes); if (mc) parts.push('<h2>2. Modal</h2>' + tbl(['Mode', 'T (s)', 'Ux', 'Uy', 'ΣUx', 'ΣUy'], mc[1].modes.slice(0, 12).map(m => [m.mode, m.T, m.Ux, m.Uy, m.SumUx, m.SumUy])));
    const sc = Object.entries(R.cases).filter(([, c]) => c.stories && c.stories.length > 1);
    if (sc.length) { parts.push('<h2>3. Story response</h2>'); sc.slice(0, 6).forEach(([k, c]) => parts.push(`<h3>${esc(k)}</h3>` + tbl(['Story', 'Z', 'Ux (m)', 'Uy (m)', 'Drift X', 'Drift Y', 'Shear X (kN)', 'Shear Y (kN)'], c.stories.slice().reverse().map(s => [s.name, s.z, s.ux, s.uy, s.driftX, s.driftY, s.vx, s.vy])))); }
    const hk = Object.keys(R.cases).find(k => R.cases[k].mon && R.cases[k].mon.hingeHist);
    if (hk) { const t = X.tables('hinges', R.cases[hk]); parts.push(`<h2>4. Plastic hinges — ${esc(hk)}</h2>` + tbl(t.head, t.rows.slice(0, 40)) + `<p class="m">${esc(t.note)}</p>`); }
    if (OS.DCPerf && OS.Design) { let t = null; try { t = OS.DCPerf.table(R, OS.DCPerf.pickCase(R)); } catch (e) { t = null; } if (t && t.rows.length) parts.push(`<h2>Design D/C vs nonlinear performance — ${esc(t.key)}</h2>` + tbl(t.head, t.rows.slice(0, 60)) + `<p class="m">${esc(t.note)}</p>`); }
    try { const t = X.tables('scwb'); if (t.rows.length) parts.push(`<h2>5. Strong column – weak beam (case ${esc(P().st.key)})</h2>` + tbl(t.head, t.rows.slice(0, 60)) + `<p class="m">${esc(t.note)}</p>`); } catch (e) { /* no sections */ }
    // charts currently in the dock and the 3D view
    const imgs = [...document.querySelectorAll('#dock canvas')].map(cv => { try { return cv.toDataURL('image/png'); } catch (e) { return null; } }).filter(Boolean);
    const vcv = A().viewer && A().viewer.cv; let vimg = null; try { vimg = vcv && vcv.toDataURL('image/png'); } catch (e) { /* tainted */ }
    parts.push('<h2>6. Figures</h2>' + (vimg ? `<img src="${vimg}" style="max-width:100%">` : '') + imgs.map(s => `<img src="${s}" style="width:48%;margin:1%">`).join(''));
    parts.push('<p class="m">Note: results computed by OpenSees; default parameters (ASCE 41 criteria, Haselton equations, etc.) must be checked against the applicable standards before design or assessment use.</p>');
    const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Report ${esc(Mdl.name || '')}</title><style>body{font-family:Segoe UI,Arial,sans-serif;margin:28px;color:#1d2530}h1{font-size:22px}h2{font-size:17px;border-bottom:2px solid #1663c7;padding-bottom:3px;margin-top:26px}h3{font-size:14px}table{border-collapse:collapse;font-size:11.5px;margin:6px 0}td,th{border:1px solid #c9d0da;padding:3px 7px;text-align:right}th{background:#eef2f7}td:first-child{text-align:left}.m{color:#5d6b7c;font-size:12px}@media print{h2{page-break-after:avoid}img{page-break-inside:avoid}}</style></head><body>${parts.join('\n')}</body></html>`;
    A().download((Mdl.name || 'report').replace(/\W+/g, '_') + '_report.html', html, 'text/html');
    A().toast('Report downloaded — open it and Print › Save as PDF', 4000);
  };

  // ---------- animation export (WebM) over the stored load steps ----------
  // Video export: interpolated frames between the stored steps (smooth motion), chosen duration and frame rate.
  X.animate = () => {
    const Pp = P(), r = Pp.cur(); if (!r || !r.snaps || r.snaps.length < 2) return OS.say('The active case has no stored steps (choose a pushover / NLTHA / nonlinear static case).');
    const cv = A().viewer && A().viewer.cv; if (!cv || !cv.captureStream || !G.MediaRecorder) return OS.say('Video recording is not supported in this browser.');
    const n = r.snaps.length, o = { dur: Pp.st.playSec || 8, fps: 60, hold: 1 };
    const isTH = /TimeHistory|IDA/.test(r.caseType || ''), steps = r.snaps[n - 1].step || n;
    const hint = n < 60 ? `Only ${n} stored steps: motion between them is interpolated linearly.` + (isTH ? ' For time histories raise Analyze › Analysis Options › Stored steps (e.g. ' + Math.min(steps, 500) + ') and run again, otherwise the oscillation peaks between snapshots are lost.' : ' For more detail raise Stored steps (e.g. 100) and run again.') : `${n} stored steps.`;
    const frm = D.form(o, [['dur', 'Video duration', 'num', 's'], ['fps', 'Frame rate', 'select', [30, 60]], ['hold', 'Hold last frame', 'num', 's']]);
    D.open('Export Animation (MP4 / WebM)', h('div', {}, frm, h('div', { class: 'note' }, hint, ' Tip: set the view, deformation scale and contour first; keep the window visible while recording.')),
      [h('button', { class: 'btn', onclick: () => D.close() }, 'Cancel'), h('button', { class: 'btn pri', onclick: () => { D.close(); record(+o.dur || 8, +o.fps || 60, +o.hold || 0); } }, 'Record')], '480px');
    async function record(dur, fps, hold) {
      const st = Pp.st, frames = Math.max(2, Math.round(dur * fps)), raf = () => new Promise(res => requestAnimationFrame(() => requestAnimationFrame(res)));
      const stream = cv.captureStream(0), track = stream.getVideoTracks()[0];
      const mime = ['video/mp4;codecs=avc1.640028', 'video/mp4;codecs=avc1.42E01E', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find(m => MediaRecorder.isTypeSupported(m));
      const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 8e6 }), chunks = [];
      rec.ondataavailable = e => e.data.size && chunks.push(e.data); rec.start();
      st.play = false; A().toast('Recording animation…', 2000);
      const frameAt = async (p) => { st.step = Math.min(n - 1, Math.floor(p)); st.tw = Math.min(1, p - st.step); Pp.cache = {}; Pp.refresh(); await raf(); track.requestFrame ? track.requestFrame() : 0; await new Promise(res => setTimeout(res, 1000 / fps)); };
      for (let f = 0; f <= frames; f++) await frameAt(f / frames * (n - 1));
      for (let f = 0; f < Math.round(hold * fps); f++) await frameAt(n - 1);
      await new Promise(res => { rec.onstop = res; rec.stop(); });
      st.tw = 0; Pp.cache = {}; Pp.refresh();
      const mp4 = /mp4/.test(mime), blob = new Blob(chunks, { type: mp4 ? 'video/mp4' : 'video/webm' }), url = URL.createObjectURL(blob), a = h('a', { href: url, download: (st.key || 'animation') + (mp4 ? '.mp4' : '.webm') });
      document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 5000);
      A().toast('Animation saved (' + (blob.size / 1048576).toFixed(1) + ' MB)');
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
