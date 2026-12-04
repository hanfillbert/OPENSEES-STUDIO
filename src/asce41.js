/* OpenSees Studio — X5: ASCE 41-17 assessment per member (existing buildings) with retrofit suggestions.
   For one nonlinear case (pushover / NLTHA) and a target performance level (IO / LS / CP), every frame object gets:
     · flexure (deformation-controlled): the max plastic rotation of its hinges against the acceptance criteria, recomputed per member —
         RC columns: ASCE 41-17 Eq. 10-3 / 10-4 and Table 10-8 (IO = 0.15a ≤ 0.005, LS = 0.5b, CP = 0.7b) with the axial load NUD of the case,
           NUG = QD + 0.25·QL (Eq. 7-1, 25 % of the unreduced live load), ρt = Av/(bw·s) and VyE/VColOE, VyE = 2Mn(NUD)/lclear,
           VColOE = Eq. 10-5 (SI): kn·λ[αcol·Av·fyt·d/s + 0.5√f′c/(M/Vd)·√(1 + NUG/(0.5√f′c·Ag))·0.8Ag], kn = 1, 2 ≤ M/Vd ≤ 4,
           αcol = 1 for s/d ≤ 0.75, 0 for s/d ≥ 1 (linear between);
         RC beams: ASCE 41-17 Table 10-7 condition i (values as in FEMA 356 Table 6-7), linear interpolation in (ρ − ρ′)/ρbal and
           V/(bw·d·√f′c) (0.25 / 0.5 MPa units), conforming when s ≤ d/3 and Vs ≥ 3/4·V;
         steel members: the hinge criteria of the model (ASCE 41 Chapter 9, from OS.Hinge.criteria);
     · shear (force-controlled): Vmax of the case against κ·Vn with lower-bound strengths (columns VColOE, beams Vc + Vs of ACI 318-19
       §22.5 with Vc = 0.17√f′c·bw·d, steel 0.6Fy·Aw), κ from Define › Existing Materials (ASCE 41-17 §6.2.4);
     · flags of the non-ductile checks (X2: shear / axial / joint failure, X3: short lap splices) and retrofit suggestions
       (required ρt from Eq. 10-3 / 10-4, required extra shear strength ΔV, joint / splice confinement, global stiffening).
   Not included: walls and slabs (shell members), foundations, secondary components. Units: kN, m (sections mm, materials MPa). */
(function (G) {
  const OS = G.OS; const A41 = OS.A41 = {};
  const LV = ['IO', 'LS', 'CP'];
  const matOf = (m, n) => (m.materials || []).find(x => x.name === n) || {};
  const secOf = (m, n) => (m.frameSections || []).find(s => s.name === n);
  const lb = (mt, k) => +(mt.existLB ?? mt[k]) || 0;   // lower-bound strength (existing materials applied → stored LB; else the material value)
  A41.opts = (m) => Object.assign({ level: 'LS', case: '' }, (m.settings && m.settings.a41) || {});
  // ---------- RC column (ASCE 41-17 §10.4.2) ----------
  A41.alphaCol = (s_d) => s_d <= 0.75 ? 1 : s_d >= 1 ? 0 : (1 - s_d) / 0.25;
  A41.vcol = (o) => {   // o: { b, h, d, s, Av, fyt, fc, NUG (kN), MVd } → kN (kn = λ = 1)
    const Ag = o.b * o.h, sq = Math.sqrt(o.fc), mvd = Math.min(4, Math.max(2, o.MVd));
    const Vs = A41.alphaCol(o.s / o.d) * o.Av * o.fyt * o.d / o.s, Vc = 0.5 * sq / mvd * Math.sqrt(Math.max(0, 1 + o.NUG * 1e3 / (0.5 * sq * Ag))) * 0.8 * Ag;
    return (Vs + Vc) / 1000;
  };
  A41.colParams = (nud, rhoT, vr, nug, fc, fyt) => {   // nud, nug = N/(Ag f′c) ratios
    const a = Math.max(0, 0.042 - 0.043 * nud + 0.63 * rhoT - 0.023 * vr);
    const b = Math.max(a, 0.5 / (5 + nug / 0.8 / Math.max(1e-6, rhoT) * fc / fyt) - 0.01);
    return { a, b, IO: Math.min(0.15 * a, 0.005), LS: 0.5 * b, CP: 0.7 * b };
  };
  // ---------- RC beam (ASCE 41-17 Table 10-7, condition i) ----------
  // rows: [ (ρ−ρ′)/ρbal, conforming, v/(√f′c) MPa ] → [a, b, IO, LS, CP]
  A41.BEAM = { C: { 0: { lo: [0.025, 0.05, 0.010, 0.025, 0.05], hi: [0.02, 0.04, 0.005, 0.02, 0.04] }, 0.5: { lo: [0.02, 0.03, 0.005, 0.02, 0.03], hi: [0.015, 0.02, 0.005, 0.015, 0.02] } },
    NC: { 0: { lo: [0.02, 0.03, 0.005, 0.02, 0.03], hi: [0.01, 0.015, 0.0015, 0.01, 0.015] }, 0.5: { lo: [0.01, 0.015, 0.005, 0.01, 0.015], hi: [0.005, 0.01, 0.0015, 0.005, 0.01] } } };
  A41.beamParams = (rr, conf, vs) => {
    const T = A41.BEAM[conf ? 'C' : 'NC'], tr = Math.min(1, Math.max(0, rr / 0.5)), tv = Math.min(1, Math.max(0, (vs - 0.25) / 0.25));
    const lerp = (p, q, t) => p.map((x, i) => x + (q[i] - x) * t), row = (k) => lerp(T[k].lo, T[k].hi, tv), v = lerp(row(0), row(0.5), tr);
    return { a: v[0], b: v[1], IO: v[2], LS: v[3], CP: v[4] };
  };
  // ---------- demands of one case per frame object ----------
  A41.demands = (R, r) => {
    const n = R.nst || 3, frames = R.model.frames || [], out = new Map(), ord = (R.model.order && R.model.order.frames) || frames.map(f => f.tag), pos = new Map(ord.map((t, i) => [t, i]));
    const get = (f) => { let o = out.get(f.fid); if (!o) { o = { fid: f.fid, kind: f.kind, sec: f.sec, tp: null, V2: 0, V3: 0, Nc: 0, Nt: 0, ac: null, tags: [] }; out.set(f.fid, o); } o.tags.push(f.tag); return o; };
    const take = (o, F) => { for (let k = 0; k < n; k++) { const N = F[k], v2 = Math.abs(F[n + k]), v3 = Math.abs(F[2 * n + k]); o.V2 = Math.max(o.V2, v2); o.V3 = Math.max(o.V3, v3); o.Nc = Math.max(o.Nc, -N); o.Nt = Math.max(o.Nt, N); } };
    frames.forEach(f => { const o = get(f);
      if (r.snaps && r.snaps.length && r.snaps[0].frc && r.snaps[0].frc.length) r.snaps.forEach(sn => { const i = pos.get(f.tag); if (i != null) take(o, sn.frc.slice(i * 6 * n, (i + 1) * 6 * n)); });
      else ['max', 'min'].forEach(sd => { const F = r.forces && r.forces[sd] && r.forces[sd][f.tag]; if (F) take(o, F); }); });
    const byTag = new Map(frames.map(f => [f.tag, f])), hp = r.hingeMax || (r.snaps && r.snaps.length && r.snaps[r.snaps.length - 1].hp) || r.hinge || null;
    (R.model.hinges || []).forEach((g, i) => { const f = byTag.get(g.ele); if (!f || !hp) return; const o = out.get(f.fid); const tp = Math.abs(hp[i] || 0); if (o.tp == null || tp > o.tp) { o.tp = tp; o.ac = g.ac; } });
    return out;
  };
  // gravity axial load NUG = QD + 0.25 QL from the linear dead / live cases (compression positive, kN)
  A41.gravityN = (m, R) => {
    const pt = {}; (m.patterns || []).forEach(p => { pt[p.name] = p.type; }); const fac = [];
    (m.cases || []).forEach(c => { if (c.type !== 'LinearStatic' || !R.cases[c.name] || !R.cases[c.name].forces) return; const ty = (c.loads || []).map(l => pt[l.pat]);
      if (ty.length && ty.every(t => t === 'Dead' || t === 'SuperDead')) fac.push([c.name, 1.0]); else if (ty.length && ty.every(t => /Live/.test(t || ''))) fac.push([c.name, 0.25]); });
    const n = R.nst || 3, out = new Map();
    (R.model.frames || []).forEach(f => { let N = 0; fac.forEach(([k, a]) => { const F = (R.cases[k].forces.max || {})[f.tag]; if (F) N += a * -F[0]; }); out.set(f.fid, Math.max(out.get(f.fid) || 0, N)); });
    return { N: out, found: fac.length > 0 };
  };
  const storyOf = (m, fid) => { const f = m.frames.find(x => x.id === fid); if (!f || !OS.Tables || !OS.Tables.storyName) return ''; const a = OS.nodeById(m, f.i), b = OS.nodeById(m, f.j); return OS.Tables.storyName(m, Math.max(a.z, b.z)); };
  // required ρt for a column so that the target limit ≥ θp (bisection on Eq. 10-3 / 10-4), or null when not reachable by ρt ≤ 0.03
  A41.rhoNeed = (tp, level, nud, vr, nug, fc, fyt) => { const f = (r) => A41.colParams(nud, r, vr, nug, fc, fyt)[level]; if (f(0.03) < tp) return null; let lo = 0, hi = 0.03; for (let i = 0; i < 50; i++) { const md = (lo + hi) / 2; if (f(md) >= tp) hi = md; else lo = md; } return hi; };
  A41.assess = (m, R, key, level) => {
    const DS = OS.Design, r = R.cases[key], kap = OS.Exist ? OS.Exist.kappa(m) : 1, dem = A41.demands(R, r), grav = A41.gravityN(m, R), rows = [];
    const sp = r.springMax || {}, shS = (R.model.shearSprings || []), jtS = (R.model.jointSprings || []);
    const shFail = new Map(), axFail = new Map(), jtFail = new Map();
    shS.forEach((s, i) => { const v = (sp.shear || [])[i]; if (!v) return; const sh = v[2] > s.e2[0] || v[3] > s.e2[1] || v[0] > s.drift2 || v[1] > s.drift3; if (sh) shFail.set(s.fid, true); if (sh && (v[0] > s.adrift2 || v[1] > s.adrift3)) axFail.set(s.fid, true); });
    jtS.forEach((j, i) => { const g = (sp.joint || [])[i] || 0; if (g > j.gFail) { jtFail.set(j.fid, true); jtFail.set(j.col, true); } });
    dem.forEach(o => {
      const s = secOf(m, o.sec), f = m.frames.find(x => x.id === o.fid); if (!s || !f) return;
      const rc = ['RectRC', 'CircRC'].includes(s.shape), steel = ['ISteel', 'Box', 'Pipe'].includes(s.shape); if (!rc && !steel) return;
      const row = { fid: o.fid, kind: o.kind, sec: o.sec, story: storyOf(m, o.fid), tp: o.tp, crit: null, src: '', V: Math.max(o.V2, o.V3), Vn: null, kap, nud: null, notes: [], fixes: [] };
      if (rc && s.shape === 'RectRC') {
        const cm = matOf(m, s.mat), rm = matOf(m, s.rebarMat), tm = matOf(m, s.tieMat || s.rebarMat), fcE = +cm.fc || 30, fyE = +rm.fy || 420, fytE = +tm.fy || fyE, fcL = lb(cm, 'fc') || fcE, fytL = lb(tm, 'fy') || fytE;
        const b = +s.b, hh = +s.h, cov = +s.cover || 40, dt = +s.tie || 10, db = +s.dia || 19, st = +s.sTie || 150, Atie = Math.PI * dt * dt / 4;
        const info = DS.memberInfo(o.fid) || {}, L = info.L || 3000;
        if (o.kind === 'Column') {
          // shear direction: the larger V; V2 acts along local y (depth h), V3 along local z (depth b)
          const along2 = o.V2 >= o.V3, H = along2 ? hh : b, W = along2 ? b : hh, d = 0.8 * H, legs = +(along2 ? (s.legsX ?? 2) : (s.legsY ?? 2)), Av = legs * Atie, Ag = b * hh;
          const lc = Math.max(0.3 * L, L - (Math.max(info.hbI || 0, info.hbJ || 0))), NUD = o.Nc, NUG = grav.found ? (grav.N.get(o.fid) || 0) : NUD;
          const Mn = DS.aciPM(s, fcE, fyE, along2 ? 'z' : 'y', NUD).Mn, VyE = 2 * Mn / (lc / 1000);
          const VcolE = A41.vcol({ b: W, h: H, d, s: st, Av, fyt: fytE, fc: fcE, NUG, MVd: lc / (2 * d) }), VcolL = A41.vcol({ b: W, h: H, d, s: st, Av, fyt: fytL, fc: fcL, NUG, MVd: lc / (2 * d) });
          const rhoT = Av / (W * st), nud = NUD * 1e3 / (Ag * fcE), nug = NUG * 1e3 / (Ag * fcE), vr = VyE / VcolE;
          row.crit = A41.colParams(nud, rhoT, vr, nug, fcE, fytE); row.nud = nud; row.Vn = VcolL;
          row.src = `Eq. 10-3/10-4: ν ${nud.toFixed(2)}, ρt ${rhoT.toFixed(4)}, VyE/VColOE ${vr.toFixed(2)}`;
          if (vr > 1) row.notes.push(`shear-controlled (VyE/VColOE = ${vr.toFixed(2)} > 1)`);
          if (nud > 0.6) row.notes.push(`high axial load ν = ${nud.toFixed(2)}`);
          row.need = row.tp != null && row.tp > row.crit[level] ? A41.rhoNeed(row.tp, level, nud, vr, nug, fcE, fytE) : undefined; row.rhoT = rhoT;
        } else {
          const c = DS.beamCheck(s, fcE, fyE, { Mpos: 0, Mneg: 0, Vu: 0, Tu: 0, Vg: 0 }, { L, hcI: 0, hcJ: 0 }), d = c.d || hh - cov - dt - db / 2;
          const rbal = 0.85 * DS.beta1(fcE) * fcE / fyE * 600 / (600 + fyE), rr = (Math.max(c.AsT, c.AsB) - Math.min(c.AsT, c.AsB)) / (b * d) / rbal;
          const Av = +(s.legsX ?? 2) * Atie, VsE = Av * fytE * d / st / 1000, vs = row.V * 1e3 / (b * d * Math.sqrt(fcE)), conf = st <= d / 3 && VsE >= 0.75 * row.V;
          row.crit = A41.beamParams(rr, conf, vs); row.Vn = (0.17 * Math.sqrt(fcL) * b * d + Av * fytL * d / st) / 1000;
          row.src = `Table 10-7: (ρ−ρ′)/ρbal ${rr.toFixed(2)}, ${conf ? 'C' : 'NC'}, V/(bw d √f′c) ${vs.toFixed(2)}`;
        }
        const spl = OS.OldRC && OS.OldRC.splice(m, s); if (spl && spl.factor < 0.999) { row.notes.push(`short lap splice (fs/fy = ${spl.factor.toFixed(2)})`); row.fixes.push('Confine the lap-splice region (steel jacket or FRP wrap, ACI 440.2R) or add an RC jacket with new continuous bars.'); }
      } else if (steel) {
        const sm = matOf(m, s.mat), FyL = lb(sm, 'fy') || 250, aw = s.shape === 'ISteel' ? (+s.d) * (+s.tw) : s.shape === 'Box' ? 2 * (+s.d) * (+s.t) : Math.PI * (+s.D) * (+s.t) / 2;
        row.Vn = 0.6 * FyL * aw / 1000; row.crit = o.ac || OS.Hinge.criteria(s, m, o.kind); row.src = (row.crit && row.crit.src) || 'hinge criteria of the model';
      }
      if (!row.crit && o.ac) { row.crit = o.ac; row.src = 'hinge criteria of the model'; }
      // checks
      row.rot = row.crit && row.tp != null ? row.tp / Math.max(1e-9, row.crit[level]) : null;
      if (row.tp == null) row.notes.push('no plastic hinge in the model (elastic member): flexure not assessed');
      row.lvl = row.tp == null ? 'no hinge' : row.crit ? (row.tp <= 2e-4 ? 'elastic' : row.tp <= row.crit.IO ? '≤ IO' : row.tp <= row.crit.LS ? 'IO–LS' : row.tp <= row.crit.CP ? 'LS–CP' : '> CP') : '';
      row.sh = row.Vn ? row.V / (kap * row.Vn) : null;
      if (shFail.get(o.fid)) row.notes.push('shear spring failure (X2)'); if (axFail.get(o.fid)) row.notes.push('AXIAL FAILURE after shear failure (X2)'); if (jtFail.get(o.fid)) row.notes.push('joint shear failure at an end (X2)');
      row.ok = !(row.rot > 1) && !(row.sh > 1) && !axFail.get(o.fid) && !shFail.get(o.fid);
      // retrofit suggestions
      if (axFail.get(o.fid)) row.fixes.unshift('PRIORITY: the column may lose its gravity load — confine it (RC / steel jacket, FRP wrap) or add supplementary columns / shoring.');
      if (row.sh > 1 || shFail.get(o.fid)) row.fixes.push(`Add shear strength ΔV ≈ ${Math.max(0, row.V / kap - (row.Vn || 0)).toFixed(0)} kN: ${o.kind === 'Column' ? 'RC or steel jacket, or FRP wrap' : rc ? 'FRP U-wrap or bonded steel plates' : 'web doubler plates'} (FRP design per ACI 440.2R).`);
      if (row.rot > 1) {
        if (o.kind === 'Column' && rc) row.fixes.push(row.need ? `Raise the confinement to ρt ≈ ${row.need.toFixed(4)} (now ${row.rhoT.toFixed(4)}) with a jacket or FRP wrap, or reduce the drift (walls / braces).` : 'Confinement alone cannot reach the limit: reduce the drift demand (shear walls, steel braces or dampers) or jacket the column with new longitudinal bars.');
        else if (o.kind === 'Column') row.fixes.push('Reduce the drift demand (braces / walls) or strengthen the column (cover plates, encasement).');
        else row.fixes.push('Reduce the drift demand (walls / braces / dampers); strengthening the beam alone moves the hinging into the columns — check strong column–weak beam.');
      }
      if (jtFail.get(o.fid)) row.fixes.push('Joint jacketing (RC or steel) or FRP on the joint faces.');
      rows.push(row);
    });
    const cols = rows.filter(x => x.kind === 'Column'), badC = cols.filter(x => !x.ok).length, glob = [];
    if (cols.length && badC / cols.length > 0.2) glob.push(`${badC} of ${cols.length} columns fail: a global retrofit is more effective than member-by-member work — add shear walls or steel braces (or dampers / isolation) to cut the drift, then re-run.`);
    if ([...axFail.keys()].length) glob.push(`${axFail.size} column(s) reach the axial-failure drift: collapse risk — retrofit these first.`);
    return { rows, kap, level, key, glob, gravFound: grav.found };
  };
  // D11: member category for the 3D view and counts: 0.5 OK (elastic / ≤ IO), 1.5 OK inelastic, 2.5 flexure NG, 3.5 shear / axial / joint NG
  A41.cat = (x) => x.ok ? ((x.tp == null || (x.crit && x.tp <= x.crit.IO)) ? 0.5 : 1.5) : (x.sh > 1 || /failure/i.test(x.notes.join(' '))) ? 3.5 : 2.5;
  A41.byTag = (m, R, key, level) => {
    const o = A41.opts(m); level = level || o.level; key = key && R.cases[key] && (R.cases[key].hingeMax || (OS.DCPerf && OS.DCPerf.isNonlinear(R.cases[key]))) ? key : (o.case && R.cases[o.case] ? o.case : A41.pickCase(R));
    const out = new Map(); if (!key) return out; const a = A41.assess(m, R, key, level), c = new Map(a.rows.map(x => [x.fid, A41.cat(x)]));
    (R.model.frames || []).forEach(f => { const v = c.get(f.fid); if (v != null) out.set(f.tag, v); }); return out;
  };
  // failing members per suggested retrofit kind, for Design › Retrofit Proposal (D5)
  A41.retrofitSets = (a) => { const bad = a.rows.filter(x => !x.ok), col = bad.filter(x => x.kind === 'Column'), beam = bad.filter(x => x.kind === 'Beam');
    return { columns: col.map(x => x.fid), shearCols: col.filter(x => x.sh > 1).map(x => x.fid), beams: beam.map(x => x.fid), global: a.glob.length > 0 }; };
  A41.pickCase = (R) => OS.DCPerf ? OS.DCPerf.pickCase(R) : Object.keys(R.cases || {}).find(k => R.cases[k].hingeMax);
  const f3 = v => v == null || !isFinite(v) ? '' : +(+v).toFixed(3), f4 = v => v == null || !isFinite(v) ? '' : +(+v).toPrecision(3);
  A41.table = (m, R, key, level) => {
    const o = A41.opts(m); level = level || o.level; key = key || (o.case && R.cases[o.case] ? o.case : A41.pickCase(R));
    const head = ['Object', 'Type', 'Section', 'Story', 'θp max (rad)', 'IO', 'LS', 'CP', 'Level reached', `θp / ${level}`, 'Criteria basis', 'Vmax (kN)', 'κ·Vn lower bound (kN)', 'V / κVn', 'Status', 'Notes', 'Retrofit suggestion'];
    if (!key || !R.cases[key]) return { head, rows: [], note: 'Needs a nonlinear case (pushover or NLTHA) with plastic hinges in the results.' };
    const a = A41.assess(m, R, key, level);
    const rows = a.rows.sort((x, y) => (x.ok - y.ok) || ((y.rot || 0) - (x.rot || 0))).map(x => [x.fid, x.kind, x.sec, x.story, f4(x.tp), x.crit ? f4(x.crit.IO) : '', x.crit ? f4(x.crit.LS) : '', x.crit ? f4(x.crit.CP) : '', x.lvl, f3(x.rot), x.src, f3(x.V), x.Vn ? f3(a.kap * x.Vn) : '', f3(x.sh), x.ok ? 'OK' : 'NOT OK', x.notes.join('; '), x.fixes.join(' ')]);
    return { head, rows, key,
      note: `Case ${key}, target ${level}, κ = ${a.kap}. Flexure is deformation-controlled (plastic rotation against ASCE 41-17 Table 10-7 / Eq. 10-3, 10-4 and Table 10-8 / Chapter 9 criteria with expected strengths); shear is force-controlled against κ·Vn with lower-bound strengths. ` +
        (a.gravFound ? 'NUG = QD + 0.25QL from the linear dead / live cases. ' : 'No linear dead / live case in the results: NUG taken as the axial load of the case. ') +
        'Shell walls, slabs and foundations are not assessed here. ' + a.glob.join(' ') };
  };
  A41.dialog = () => {
    const App = OS.App, m = App.M, R = App.R, h = OS.h, D = OS.Dlg;
    if (!R || !R.cases) return OS.say('Run a nonlinear case (pushover or time history) first.');
    const ks = Object.keys(R.cases).filter(k => OS.DCPerf ? OS.DCPerf.isNonlinear(R.cases[k]) : R.cases[k].hingeMax); if (!ks.length) return OS.say('No nonlinear case in the results.');
    const o = A41.opts(m); if (!ks.includes(o.case)) o.case = A41.pickCase(R) || ks[0];
    const body = h('div'), list = h('div');
    const draw = () => { m.settings = m.settings || {}; m.settings.a41 = { level: o.level, case: o.case }; const a = A41.assess(m, R, o.case, o.level), bad = a.rows.filter(x => !x.ok);
      list.innerHTML = ''; list.append(h('div', { class: bad.length ? 'note' : 'okbox' }, `${a.rows.length} members checked for ${o.level} in case ${o.case} (κ = ${a.kap}) — ${bad.length ? bad.length + ' do not satisfy the acceptance criteria.' : 'all satisfy the acceptance criteria.'}`));
      if (!a.rows.length && (R.model.frames || []).length) list.append(h('div', { class: 'note' }, 'The frame objects of these results are not in the current model (results of another model?) — run the analysis again.'));
      a.glob.forEach(t => list.append(h('div', { class: 'note' }, t)));
      bad.slice(0, 50).forEach(x => list.append(h('div', { style: { borderBottom: '1px solid #e3e7ee', padding: '6px 0' } },
        h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center' } }, OS.Diag ? OS.Diag.goBtn([x.fid]) : '', h('b', {}, `${x.kind} ${x.fid}`), h('span', { class: 'small' }, `${x.sec} · ${x.story} · ${x.lvl || ''}${x.rot != null ? ` · θp/${o.level} ${f3(x.rot)}` : ''}${x.sh != null ? ` · V/κVn ${f3(x.sh)}` : ''}${x.notes.length ? ' · ' + x.notes.join('; ') : ''}`)),
        h('ul', { style: { margin: '4px 0 0 18px' } }, ...x.fixes.map(t => h('li', { class: 'small' }, t))))));
      if (bad.length > 50) list.append(h('div', { class: 'small muted' }, `… ${bad.length - 50} more in the table.`)); };
    const sc = h('select', { onchange: e => { o.case = e.target.value; draw(); } }, ...ks.map(k => h('option', { value: k }, k))); sc.value = o.case;
    const sl = h('select', { onchange: e => { o.level = e.target.value; draw(); } }, ...LV.map(k => h('option', { value: k }, { IO: 'Immediate Occupancy (IO)', LS: 'Life Safety (LS)', CP: 'Collapse Prevention (CP)' }[k]))); sl.value = o.level;
    body.append(h('div', { style: { display: 'flex', gap: '14px', marginBottom: '8px' } }, h('label', {}, 'Case ', sc), h('label', {}, 'Target performance ', sl)), list);
    draw();
    D.open('ASCE 41-17 Assessment per Member (existing building)', body, [h('button', { class: 'btn', onclick: () => { D.close(); OS.Tables.view(['ASCE 41-17 acceptance per member and retrofit suggestions']); } }, 'Show table'), h('button', { class: 'btn', onclick: () => { D.close(); if (App.mode !== 'post') App.setMode('post'); const P = OS.Post; if (P && P.st) { P.setCase && P.setCase(o.case); P.st.mode = 'contour'; P.st.q = 'A41'; P.st.rangeMode = 'auto'; P.cache = {}; P.refresh && P.refresh(); } } }, 'Show pass / fail in 3D'),
      h('button', { class: 'btn', onclick: () => { const s = A41.retrofitSets(A41.assess(m, R, o.case, o.level)), ids = s.columns.length ? s.columns : s.beams; if (!ids.length) return OS.say('All members satisfy the target level.');
        D.close(); if (App.mode !== 'model') App.setMode('model'); App.sel.clear(); ids.forEach(i => App.sel.add(i)); App.refreshSel && App.refreshSel(); if (OS.Retrofit) OS.Retrofit.dialog(); } }, 'Retrofit failing members…'),
      h('button', { class: 'btn pri', onclick: () => D.close() }, 'Close')], 'min(1000px,98vw)');
  };
  if (OS.Tables && OS.Tables.add) OS.Tables.add('Design', 'Existing Building (ASCE 41)', 'ASCE 41-17 acceptance per member and retrofit suggestions', ({ R, m }) => A41.table(m, R), { needsR: true, idCol: 0, story: (r, st) => r[3] === st });
})(typeof window !== 'undefined' ? window : globalThis);
