/* OpenSees Studio — import of ETABS (.e2k) and SAP2000 (.s2k / $2k) text models: stories, points, frames, areas,
   materials, sections, restraints. Loads, cases and RC detailing are not transferred (they are re-defined here). */
(function (G) {
  const OS = G.OS;
  const IM = OS.Import = {};
  const LEN = { M: 1, MM: 1e-3, CM: 1e-2, IN: 0.0254, INCH: 0.0254, FT: 0.3048, FEET: 0.3048 };
  const FORCE = { KN: 1, N: 1e-3, KIP: 4.44822, KIPS: 4.44822, LB: 4.44822e-3, LBF: 4.44822e-3, TONF: 9.80665, KGF: 9.80665e-3, TON: 9.80665 };
  // tokenizer keeping "quoted strings" together
  const tok = (line) => (line.match(/"[^"]*"|\S+/g) || []).map(t => t.replace(/^"|"$/g, ''));
  const kv = (t, key) => { const i = t.indexOf(key); return i >= 0 ? t[i + 1] : undefined; };

  const finish = (M, rep, src) => {
    // stories from the elevations that carry points; names kept when given
    M.stories.sort((a, b) => a.elev - b.elev);
    M.grids = { x: [...new Set(M.nodes.map(n => +n.x.toFixed(3)))].sort((a, b) => a - b), y: [...new Set(M.nodes.map(n => +n.y.toFixed(3)))].sort((a, b) => a - b) };
    M.cases = M.cases.filter(c => ['DEAD', 'LIVE', 'MODAL'].includes(c.name)); M.combos = [];
    rep.unshift(`Imported from ${src}: ${M.nodes.length} joints, ${M.frames.length} frames, ${M.areas.length} areas, ${M.stories.length} stories.`);
    rep.push('Loads, load cases, combinations and rebar detailing are not imported: define them here (RC sections get a default 4×4 D19 layout — check it!).');
    return { M, report: rep };
  };
  const newModel = (name) => { const M = OS.newEmptyModel(); M.name = name; M.materials = []; M.frameSections = []; M.shellSections = []; M.nodes = []; M.frames = []; M.areas = []; M.loads = { nodal: [], frame: [], area: [] }; return M; };
  const addMat = (M, o) => { if (M.materials.some(m => m.name === o.name)) return; const g = o.type === 'Concrete' ? OS.DB.makeMaterial({ name: o.name, type: 'Concrete', fc: o.fc || 30 }) : OS.DB.makeMaterial({ name: o.name, type: o.type === 'Rebar' ? 'Rebar' : 'Steel', fy: o.fy || 250, fu: o.fu || 410 }); if (o.E) g.E = Math.round(o.E); if (o.gamma) g.gamma = +o.gamma.toFixed(3); M.materials.push(g); };
  const ensureRebar = (M) => { if (!M.materials.some(m => m.type === 'Rebar')) M.materials.push(OS.DB.makeMaterial({ name: 'BJTS420B', type: 'Rebar', fy: 420, fu: 525 })); return M.materials.find(m => m.type === 'Rebar').name; };
  const secFrom = (M, name, mat, shape, d) => { // d: dims in mm
    const isC = (M.materials.find(m => m.name === mat) || {}).type === 'Concrete', base = { name, mat, behavior: 'Elastic', mod: { A: 1, I2: 1, I3: 1, J: 1 } };
    const S = /rect/i.test(shape) && isC ? { shape: 'RectRC', b: d.B, h: d.D, cover: 40, nbB: 4, nbH: 4, dia: 19, tie: 10, rebarMat: ensureRebar(M), confK: 1.2 }
      : /circ/i.test(shape) && isC ? { shape: 'CircRC', D: d.D, cover: 40, nbars: 8, dia: 19, tie: 10, rebarMat: ensureRebar(M), confK: 1.2 }
      : /wide flange|^I|i-section|I\/Wide/i.test(shape) ? { shape: 'ISteel', d: d.D, bf: d.BF || d.B, tf: d.TF, tw: d.TW }
      : /tube|box/i.test(shape) ? { shape: 'Box', d: d.D, b: d.B, t: d.TF || d.TW }
      : /pipe/i.test(shape) ? { shape: 'Pipe', D: d.D, t: d.TW || d.TF }
      : /circ/i.test(shape) ? { shape: 'Circ', D: d.D } : { shape: 'Rect', b: d.B || 300, h: d.D || 300 };
    M.frameSections.push(Object.assign(base, S));
  };

  // ---------- ETABS .e2k ----------
  IM.e2k = (txt, fname = 'model.e2k') => {
    const M = newModel(fname.replace(/\.\w+$/, '')), rep = [];
    let L = 1, F = 1, sec = '';
    const st = [], pts = {}, lines = {}, areas = {}, rest = [], lineAs = [], areaAs = [], shellProps = {};
    txt.split(/\r?\n/).forEach(raw => {
      const line = raw.trim(); if (!line) return;
      if (line.startsWith('$')) { sec = line.slice(1).trim().toUpperCase(); return; }
      const t = tok(line), k = t[0];
      if (k === 'UNITS') { F = FORCE[(t[1] || 'KN').toUpperCase()] || 1; L = LEN[(t[2] || 'M').toUpperCase()] || 1; }
      else if (k === 'STORY') st.push({ name: t[1], h: kv(t, 'HEIGHT'), elev: kv(t, 'ELEV') });
      else if (k === 'MATERIAL') {
        const nm = t[1]; M._m = M._m || {}; const o = M._m[nm] = M._m[nm] || { name: nm };
        const ty = kv(t, 'TYPE'); if (ty) o.type = /concrete/i.test(ty) ? 'Concrete' : /rebar/i.test(ty) ? 'Rebar' : 'Steel';
        if (kv(t, 'E') !== undefined) o.E = +kv(t, 'E') * F / (L * L) / 1000;
        if (kv(t, 'FC') !== undefined) o.fc = +kv(t, 'FC') * F / (L * L) / 1000;
        if (kv(t, 'FY') !== undefined) o.fy = +kv(t, 'FY') * F / (L * L) / 1000;
        if (kv(t, 'FU') !== undefined) o.fu = +kv(t, 'FU') * F / (L * L) / 1000;
        if (kv(t, 'WEIGHTPERVOLUME') !== undefined) o.gamma = +kv(t, 'WEIGHTPERVOLUME') * F / (L ** 3);
      }
      else if (k === 'FRAMESECTION') { M._s = M._s || {}; const o = M._s[t[1]] = M._s[t[1]] || { name: t[1], d: {} }; if (kv(t, 'MATERIAL')) o.mat = kv(t, 'MATERIAL'); if (kv(t, 'SHAPE')) o.shape = kv(t, 'SHAPE'); ['D', 'B', 'BF', 'TF', 'TW'].forEach(x => { if (kv(t, x) !== undefined) o.d[x] = +kv(t, x) * L * 1000; }); }
      else if (k === 'SHELLPROP') { const o = shellProps[t[1]] = shellProps[t[1]] || { name: t[1] }; if (kv(t, 'MATERIAL')) o.mat = kv(t, 'MATERIAL'); if (kv(t, 'PROPTYPE')) o.type = kv(t, 'PROPTYPE'); const th = kv(t, 'SLABTHICKNESS') ?? kv(t, 'WALLTHICKNESS') ?? kv(t, 'THICKNESS'); if (th !== undefined) o.t = +th * L * 1000; }
      else if (k === 'POINT' && sec.startsWith('POINT COORD')) pts[t[1]] = [+t[2] * L, +t[3] * L, t[4] !== undefined ? +t[4] * L : 0];
      else if (k === 'LINE' && sec.startsWith('LINE CONN')) lines[t[1]] = { type: t[2], i: t[3], j: t[4], dn: +(t[5] || 0) };
      else if (k === 'AREA' && sec.startsWith('AREA CONN')) { const n = +t[3]; areas[t[1]] = { type: t[2], p: t.slice(4, 4 + n), dn: t.slice(4 + n, 4 + 2 * n).map(Number) }; }
      else if (k === 'POINTASSIGN') { const r = kv(t, 'RESTRAINT'); if (r) rest.push({ p: t[1], story: t[2], r }); }
      else if (k === 'LINEASSIGN') lineAs.push({ line: t[1], story: t[2], sec: kv(t, 'SECTION') });
      else if (k === 'AREAASSIGN') areaAs.push({ area: t[1], story: t[2], sec: kv(t, 'SECTION') });
    });
    // story elevations: listed from the top with HEIGHT; the lowest has ELEV
    const ordered = st.slice().reverse(); let z = 0; const elev = {};
    ordered.forEach((s, i) => { if (i === 0) z = (s.elev !== undefined ? +s.elev : 0) * L; else z += +(s.h || 0) * L; elev[s.name] = +z.toFixed(6); });
    M.stories = ordered.map(s => ({ name: s.name, elev: elev[s.name] }));
    const below = (story, n) => { const i = ordered.findIndex(s => s.name === story); return ordered[Math.max(0, i - n)].name; };
    Object.values(M._m || {}).forEach(o => addMat(M, o)); delete M._m;
    if (!M.materials.length) addMat(M, { name: 'fc30', type: 'Concrete', fc: 30 });
    Object.values(M._s || {}).forEach(o => secFrom(M, o.name, o.mat || M.materials[0].name, o.shape || 'Rect', o.d)); delete M._s;
    Object.values(shellProps).forEach(o => M.shellSections.push({ name: o.name, kind: /wall/i.test(o.type || '') ? 'Wall' : 'Slab', model: /wall/i.test(o.type || '') ? 'ShellElastic' : 'Shell', t: o.t || 150, mat: o.mat || M.materials[0].name, mod: /wall/i.test(o.type || '') ? 0.7 : 0.25 }));
    const node = (p, story) => { const c = pts[p]; if (!c || elev[story] === undefined) return null; return OS.getNode(M, c[0], c[1], elev[story]); };
    let miss = 0;
    lineAs.forEach(a => { const ln = lines[a.line]; if (!ln) return; const ni = node(ln.i, a.story), nj = node(ln.j, ln.dn ? below(a.story, ln.dn) : a.story);
      if (!ni || !nj) { miss++; return; } if (!M.frameSections.some(s => s.name === a.sec)) { miss++; return; }
      OS.addFrame(M, ln.type === 'COLUMN' ? nj : ni, ln.type === 'COLUMN' ? ni : nj, a.sec, ln.type === 'COLUMN' ? 'Column' : ln.type === 'BRACE' ? 'Brace' : 'Beam'); });
    areaAs.forEach(a => { const ar = areas[a.area]; if (!ar) return; const ns = ar.p.map((p, i) => node(p, ar.dn[i] ? below(a.story, ar.dn[i]) : a.story)); if (ns.some(n => !n)) { miss++; return; }
      const sp = M.shellSections.find(s => s.name === a.sec); if (!sp) { if (a.sec && !/none/i.test(a.sec)) miss++; return; }
      const ids = new Set(ns.map(n => n.id)); if (ids.size < 3) return; OS.addArea(M, [...new Map(ns.map(n => [n.id, n])).values()], sp.name, ar.type === 'PANEL' || sp.kind === 'Wall' ? 'Wall' : 'Slab'); });
    rest.forEach(r => { const n = node(r.p, r.story); if (!n) return; const f = r.r.toUpperCase(); n.restraint = ['UX', 'UY', 'UZ', 'RX', 'RY', 'RZ'].map(d => f.includes(d) ? 1 : 0); });
    if (miss) rep.push(`${miss} assignments skipped (point/section not found).`);
    rep.push(`File units: force ×${F} kN, length ×${L} m.`);
    return finish(M, rep, 'ETABS .e2k');
  };

  // ---------- SAP2000 .s2k / .$2k ----------
  IM.s2k = (txt, fname = 'model.s2k') => {
    const M = newModel(fname.replace(/\.\w+$/, '')), rep = [], T = {};
    let cur = null, buf = '';
    const flush = () => { if (!cur || !buf.trim()) { buf = ''; return; } const o = {}; (buf.match(/(\w+)=("[^"]*"|\S+)/g) || []).forEach(p => { const i = p.indexOf('='); o[p.slice(0, i)] = p.slice(i + 1).replace(/^"|"$/g, ''); }); (T[cur] = T[cur] || []).push(o); buf = ''; };
    txt.split(/\r?\n/).forEach(raw => {
      const line = raw.replace(/\s+$/, ''); const m = line.match(/^\s*TABLE:\s*"([^"]+)"/i);
      if (m) { flush(); cur = m[1].toUpperCase(); return; }
      if (/^\s*END TABLE DATA/i.test(line)) { flush(); cur = null; return; }
      if (!cur) return; buf += ' ' + line.replace(/\s_$/, ''); if (!/\s_$/.test(line)) flush();
    });
    const u = ((T['PROGRAM CONTROL'] || [{}])[0].CurrUnits || 'KN, m, C').split(',').map(s => s.trim().toUpperCase());
    const F = FORCE[u[0]] || 1, L = LEN[u[1]] || 1, P = (v) => +v * F / (L * L) / 1000;
    const mats = {}; (T['MATERIAL PROPERTIES 01 - GENERAL'] || []).forEach(r => { mats[r.Material] = { name: r.Material, type: /concrete/i.test(r.Type) ? 'Concrete' : /rebar/i.test(r.Type) ? 'Rebar' : 'Steel' }; });
    (T['MATERIAL PROPERTIES 02 - BASIC MECHANICAL PROPERTIES'] || []).forEach(r => { const o = mats[r.Material] = mats[r.Material] || { name: r.Material }; if (r.E1) o.E = P(r.E1); if (r.UnitWeight) o.gamma = +r.UnitWeight * F / L ** 3; });
    (T['MATERIAL PROPERTIES 03B - CONCRETE DATA'] || []).forEach(r => { const o = mats[r.Material]; if (o && r.Fc) { o.fc = P(r.Fc); o.type = 'Concrete'; } });
    (T['MATERIAL PROPERTIES 03A - STEEL DATA'] || []).forEach(r => { const o = mats[r.Material]; if (o) { o.fy = P(r.Fy); o.fu = P(r.Fu); } });
    (T['MATERIAL PROPERTIES 03E - REBAR DATA'] || []).forEach(r => { const o = mats[r.Material]; if (o) { o.type = 'Rebar'; o.fy = P(r.Fy); o.fu = P(r.Fu); } });
    Object.values(mats).forEach(o => addMat(M, o)); if (!M.materials.length) addMat(M, { name: 'fc30', type: 'Concrete', fc: 30 });
    (T['FRAME SECTION PROPERTIES 01 - GENERAL'] || []).forEach(r => { const mm = v => v === undefined ? undefined : +v * L * 1000; secFrom(M, r.SectionName, r.Material || M.materials[0].name, r.Shape || 'Rectangular', { D: mm(r.t3), B: mm(r.t2), BF: mm(r.t2), TF: mm(r.tf), TW: mm(r.tw) }); });
    (T['AREA SECTION PROPERTIES'] || []).forEach(r => M.shellSections.push({ name: r.Section, kind: 'Slab', model: 'Shell', t: +(r.Thickness || 0.15) * L * 1000, mat: r.Material || M.materials[0].name, mod: 0.25 }));
    const J = {}; (T['JOINT COORDINATES'] || []).forEach(r => { J[r.Joint] = [+(r.XorR ?? r.X ?? 0) * L, +(r.Y ?? 0) * L, +(r.Z ?? 0) * L]; });
    const node = (id) => { const c = J[id]; return c ? OS.getNode(M, c[0], c[1], c[2]) : null; };
    const fsec = {}; (T['FRAME SECTION ASSIGNMENTS'] || []).forEach(r => { fsec[r.Frame] = r.AnalSect || r.DesignSect; });
    let miss = 0;
    (T['CONNECTIVITY - FRAME'] || []).forEach(r => { const a = node(r.JointI), b = node(r.JointJ), sn = fsec[r.Frame]; if (!a || !b || !M.frameSections.some(s => s.name === sn)) { miss++; return; } OS.addFrame(M, a.z <= b.z ? a : b, a.z <= b.z ? b : a, sn); });
    const asec = {}; (T['AREA SECTION ASSIGNMENTS'] || []).forEach(r => { asec[r.Area] = r.Section; });
    (T['CONNECTIVITY - AREA'] || []).forEach(r => { const n = +r.NumJoints || 4, ns = Array.from({ length: n }, (_, i) => node(r['Joint' + (i + 1)])); const sn = asec[r.Area]; if (ns.some(x => !x) || !M.shellSections.some(s => s.name === sn)) { miss++; return; }
      const zs = ns.map(x => x.z), vert = Math.max(...zs) - Math.min(...zs) > 0.1; if (vert) { const sp = M.shellSections.find(s => s.name === sn); sp.kind = 'Wall'; sp.model = 'ShellElastic'; sp.mod = 0.7; } OS.addArea(M, ns, sn, vert ? 'Wall' : 'Slab'); });
    (T['JOINT RESTRAINT ASSIGNMENTS'] || []).forEach(r => { const n = node(r.Joint); if (n) n.restraint = ['U1', 'U2', 'U3', 'R1', 'R2', 'R3'].map(k => /yes/i.test(r[k] || '') ? 1 : 0); });
    const zs = [...new Set(M.nodes.map(n => +n.z.toFixed(4)))].sort((a, b) => a - b); M.stories = zs.map((z, i) => ({ name: i === 0 ? 'Base' : 'Story' + i, elev: z }));
    if (miss) rep.push(`${miss} objects skipped (joint/section not found or unsupported shape).`);
    rep.push(`File units: ${u.join(', ')} → kN, m. Tables read: ${Object.keys(T).length}.`);
    return finish(M, rep, 'SAP2000 .s2k');
  };

  IM.dialog = () => {
    const App = OS.App;
    App.pickFile('.e2k,.E2K,.s2k,.S2K,.$2k,.$2K,.txt', (txt, fname) => {
      let res; try { res = /\$|s2k/i.test(fname.split('.').pop()) || /TABLE:\s*"/.test(txt) ? IM.s2k(txt, fname) : IM.e2k(txt, fname); } catch (e) { return OS.say('Could not read the file: ' + e.message); }
      if (!res.M.nodes.length) return OS.say('No geometry could be read from this file.');
      App.snapshot(); App.M = OS.migrate ? OS.migrate(res.M) : res.M; App.sel.clear(); App.R = null; App.refreshAll(); App.viewer.fit && App.viewer.fit();
      OS.say(res.report.join('\n'));
    });
  };
})(typeof window !== 'undefined' ? window : globalThis);
