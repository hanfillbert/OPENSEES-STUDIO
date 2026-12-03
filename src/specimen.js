/* OpenSees Studio — laboratory specimen mode 2D (roadmap V3).
   Builds a 2D OpenSees model (ndm 2, ndf 3, units N, mm, MPa as in a laboratory report) of one test specimen:
     • cantilever column (fiber section, forceBeamColumn),
     • beam–column joint, interior (cruciform) or exterior (T), with the joint modelled as
         – rigid (rigidLink beam from the joint centre),
         – Joint2D (Altoontash 2004): centre node + rotational panel spring (moment = τ·volume vs shear distortion γ),
         – beamColumnJoint (Lowes & Altoontash 2003): 12 bar-slip / interface-shear springs + shear panel (same M–γ),
     • RC wall, MVLEM (Orakcal et al.) or SFI_MVLEM (Kolozvari et al., FSAM panels).
   Parameters are computed from geometry and reinforcement and every one can be overwritten. The run goes through
   src/specimen.py (embedded as OS.SPECIMEN_PY). Sign convention: + displacement / force = push (to +X); compression
   negative in the materials; axial load given as compression (kN, positive). */
(function (G) {
  const OS = G.OS;
  const S = OS.Spec = {};
  const r6 = x => +(+x).toPrecision(6), sq = Math.sqrt, PI = Math.PI;

  S.TYPES = ['column', 'joint', 'wall'];
  S.JMODELS = ['BeamColumnJoint', 'Joint2D', 'rigid'];
  S.JMODELS_DRAW = ['BeamColumnJoint', 'Joint2D', 'Rotational springs', 'rigid'];   // drawn specimens: also zero-length rotational springs at the joint node
  S.WMODELS = ['MVLEM', 'SFI_MVLEM'];
  S.defaults = (type = 'column') => {
    const c = { name: type === 'joint' ? 'Joint J1' : type === 'wall' ? 'Wall W1' : 'Column C1', type, fc: 30, fy: 420, fu: 600, Es: 200000, bh: 0.01, K: 1.2, ftR: 0.1, P: 0,
      protocol: 'ACI 374.1', target: 0.035, d0: 0.0025, pfac: 1.25, punit: 'drift%', pfirst: 'push', ptable: '0.25 3\n0.5 3\n0.75 3\n1.0 3\n1.5 3\n2.0 3\n3.0 2\n4.0 2', phist: '', steps: 800, exp: '', expD: 'mm', expF: 'kN', flipD: false, flipF: false };
    if (type === 'column') Object.assign(c, { L: 1500, b: 400, h: 400, cov: 50, nT: 3, nB: 3, nS: 1, db: 19, nEle: 1, np: 5, pdelta: true, P: 500 });
    if (type === 'joint') Object.assign(c, { jtype: 'interior', jmodel: 'BeamColumnJoint', Hc: 3000, Lb: 1500, bc: 400, hc: 400, covC: 50, nC: 4, dbC: 19,
      bb: 300, hb: 500, covB: 50, nT: 4, nB: 3, dbB: 19, nEle: 2, np: 5, bsFlag: 'Strong', bsDamage: 'default', bj: null,
      tauCr: null, tauN: null, gN: 0.0075, gU: 0.03, resid: 0.2, pinchX: 0.4, pinchY: 0.2, P: 400 });
    if (type === 'wall') Object.assign(c, { wmodel: 'MVLEM', H: 2400, lw: 1200, tw: 150, lbe: 200, rhoB: 0.03, rhoW: 0.0035, rhoH: 0.0035, m: 8, cR: 0.4, nEle: 6, kH: null, nu: 0.1, alfadow: 0.01, P: 600, target: 0.025 });
    return c;
  };

  // ---------- materials (MPa), same formulas as the material library (Concrete02 / Steel02 / ConcreteCM / SteelMPF) ----------
  S.Ec = fc => 4700 * sq(fc);   // ACI 318-19 19.2.2.1(b), MPa
  const conc02 = (o, K) => { const fc = K * o.fc, ec = 0.002 * (1 + 5 * (K - 1)), eu = K > 1 ? 0.012 : 0.0035, ft = o.ftR * o.fc; return { type: 'Concrete02', args: [-fc, -ec, -0.2 * fc, -eu, 0.1, ft, ft / 0.002].map(r6) }; };
  const concCM = (o, K) => { const fc = K * o.fc, ec = Math.pow(o.fc, 0.25) / 1153 * (1 + 5 * (K - 1)), Ec = S.Ec(o.fc), ft = o.ftR * o.fc; return { type: 'ConcreteCM', args: [-fc, -ec, Ec, Math.max(1.1, o.fc / 5.2 - 1.9), 1.035, ft, 2 * ft / Ec, 1.2, 10000].map(r6) }; };
  const st02 = o => ({ type: 'Steel02', args: [o.fy, o.Es, o.bh, 18, 0.925, 0.15] });
  const stMPF = o => ({ type: 'SteelMPF', args: [o.fy, o.fy, o.Es, o.bh, o.bh, 20, 0.925, 0.15] });

  // joint panel backbone (shear stress τ, shear distortion γ), MPa
  S.panel = (o) => {
    const Ec = S.Ec(o.fc), Gc = Ec / 2.4, bj = +o.bj || Math.min(o.bc, o.bb + o.hc), vol = bj * o.hc * o.hb;
    const kN_ = o.jtype === 'exterior' ? 1.0 : 1.2;   // ACI 318M-19 Table 18.8.4.3 (no transverse beams): beams on two opposite faces 1.2, otherwise 1.0 (λ = 1)
    const tauCr = +o.tauCr || 0.29 * sq(o.fc), tauN = +o.tauN || kN_ * sq(o.fc), gCr = tauCr / Gc;
    return { bj, vol, Gc, tauCr, gCr, tauN, kN: kN_, gN: Math.max(+o.gN || 0.0075, 2 * gCr), gU: Math.max(+o.gU || 0.03, 1.5 * (+o.gN || 0.0075)), resid: +(o.resid ?? 0.2) };
  };

  // fiber section, rectangle b (out of plane) × h (in plane, local y); bars at cov from the faces (to bar centre)
  const rcSec = (tag, b, h, cov, nT, nB, nS, db, core, cover, steel) => {
    const yc = h / 2 - cov, zc = b / 2 - cov, Ab = r6(PI * db * db / 4), ny = Math.max(10, Math.round(h / 20));
    const p = [[core, ny, 1, -yc, -zc, yc, zc], [cover, 2, 1, yc, -b / 2, h / 2, b / 2], [cover, 2, 1, -h / 2, -b / 2, -yc, b / 2], [cover, ny, 1, -yc, zc, yc, b / 2], [cover, ny, 1, -yc, -b / 2, yc, -zc]].map(a => a.map(r6));
    const ly = [];
    if (nT > 0) ly.push([steel, nT, Ab, yc, -zc, yc, zc]); if (nB > 0) ly.push([steel, nB, Ab, -yc, -zc, -yc, zc]);
    if (nS > 0) { const sp = 2 * yc / (nS + 1); ly.push([steel, nS, Ab, -yc + sp, zc, yc - sp, zc], [steel, nS, Ab, -yc + sp, -zc, yc - sp, -zc]); }
    return { tag, patches: p, layers: ly.map(a => a.map(r6)) };
  };

  // path in mm at the control point
  S.path = (o, Hctl) => {
    if (o.protocol === 'mono') return { v: [r6((+o.target < 0.2 ? +o.target * Hctl : +o.target) * (o.pfirst === 'pull' ? -1 : 1))], unit: 'mm' };
    const p = OS.Lab.path(o); if (!p) return null;
    const k = p.unit === 'drift' ? Hctl : p.unit === 'm' ? 1000 : 1; return { v: p.v.map(v => r6(v * k)), unit: 'mm', dense: p.dense };
  };

  // ---------- model builder → SPEC for specimen.py (forceBeamColumn with -iter 50 1e-10: more element iterations, fewer convergence stops in cyclic softening) ----------
  S._h = { conc02, concCM, st02, stMPF, rcSec, r6 };
  S.build = (o0) => {
    if (o0.type === 'custom') return S.buildCustom(o0);
    const o = Object.assign(S.defaults(o0.type), o0), sp = { name: String(o.name || 'specimen').replace(/[^\w\- .]/g, '_'), nodes: [], fix: [], uniax: [], nd: [], sections: [], transf: [], integ: [], elements: [], rigid: [], monitors: [], axial: [], view: { lines: [], supports: [], panel: null }, notes: [] };
    const N = (t, x, y) => { sp.nodes.push([t, r6(x), r6(y)]); return t; };
    const xy = t => sp.nodes.find(n => n[0] === t);
    let mt = 0; const U = (d) => { sp.uniax.push({ tag: ++mt, type: d.type, args: d.args }); return mt; };
    let et = 0; const E = (type, args) => { sp.elements.push({ type, tag: ++et, args }); return et; };
    let nt = 100;
    const seg = (i, j, n, transf, integ, kind) => { const a = xy(i), b = xy(j), ids = []; let p = i; for (let k = 1; k <= n; k++) { const q = k === n ? j : N(++nt, a[1] + (b[1] - a[1]) * k / n, a[2] + (b[2] - a[2]) * k / n); ids.push(E('forceBeamColumn', [p, q, transf, integ, '-iter', 50, 1e-10])); p = q; }
      sp.view.lines.push([a[1], a[2], b[1], b[2], kind]); return ids; };
    const mon = (name, kind, extra, unit) => sp.monitors.push(Object.assign({ name, kind, unit }, extra));
    let H;
    if (o.type === 'column') {
      H = o.L; N(1, 0, 0); N(2, 0, o.L); sp.fix.push([1, 1, 1, 1]); sp.view.supports.push([0, 0, 'fixed']);
      const cc = U(conc02(o, o.K)), cu = U(conc02(o, 1)), s = U(st02(o));
      sp.sections.push(rcSec(1, o.b, o.h, o.cov, o.nT, o.nB, o.nS, o.db, cc, cu, s));
      sp.transf.push({ type: o.pdelta ? 'PDelta' : 'Linear', tag: 1 }); sp.integ.push({ type: 'Lobatto', tag: 1, sec: 1, np: Math.max(3, o.np | 0) });
      const el = seg(1, 2, Math.max(1, o.nEle | 0), 1, 1, 'col');
      if (o.P) sp.axial.push([2, 0, -o.P * 1000]);
      sp.control = { node: 2, dof: 1 };
      const yb = o.h / 2 - o.cov;
      mon('Base moment (kNm)', 'reac', { nodes: [1], dof: 3, f: -1e-6 }, 'kNm');
      mon('Base curvature (1/m)', 'ele', { ele: el[0], resp: ['section', 1, 'deformation'], idx: 1, f: 1000 }, '1/m');
      mon('Strain, bar at +y face (base)', 'ele', { ele: el[0], resp: ['section', 1, 'fiber', r6(yb), 0.0, 'stressStrain'], idx: 1 }, 'strain');
      mon('Strain, bar at −y face (base)', 'ele', { ele: el[0], resp: ['section', 1, 'fiber', r6(-yb), 0.0, 'stressStrain'], idx: 1 }, 'strain');
      mon('Stress, bar at +y face (base) (MPa)', 'ele', { ele: el[0], resp: ['section', 1, 'fiber', r6(yb), 0.0, 'stressStrain'], idx: 0 }, 'MPa');
      mon('Strain, cover concrete +y edge (base)', 'ele', { ele: el[0], resp: ['section', 1, 'fiber', r6(o.h / 2 - 1), 0.0, 'stressStrain'], idx: 1 }, 'strain');
    }
    if (o.type === 'joint') {
      const ext = o.jtype === 'exterior', pn = S.panel(o); H = o.Hc;
      N(1, 0, -o.Hc / 2); N(2, 0, o.Hc / 2); N(3, o.Lb, 0); if (!ext) N(4, -o.Lb, 0);
      N(11, 0, -o.hb / 2); N(12, o.hc / 2, 0); N(13, 0, o.hb / 2); N(14, -o.hc / 2, 0);
      sp.fix.push([1, 1, 1, 0], [3, 0, 1, 0]); if (!ext) sp.fix.push([4, 0, 1, 0]);
      sp.view.supports.push([0, -o.Hc / 2, 'pin'], [o.Lb, 0, 'roller']); if (!ext) sp.view.supports.push([-o.Lb, 0, 'roller']);
      sp.view.panel = [o.hc, o.hb, o.jmodel];
      const cc = U(conc02(o, o.K)), cu = U(conc02(o, 1)), s = U(st02(o));
      sp.sections.push(rcSec(1, o.bc, o.hc, o.covC, o.nC, o.nC, 0, o.dbC, cc, cu, s), rcSec(2, o.bb, o.hb, o.covB, o.nT, o.nB, 0, o.dbB, cc, cu, s));
      sp.transf.push({ type: 'PDelta', tag: 1 }, { type: 'Linear', tag: 2 });
      sp.integ.push({ type: 'Lobatto', tag: 1, sec: 1, np: Math.max(3, o.np | 0) }, { type: 'Lobatto', tag: 2, sec: 2, np: Math.max(3, o.np | 0) });
      const ne = Math.max(1, o.nEle | 0);
      seg(1, 11, ne, 1, 1, 'col'); seg(13, 2, ne, 1, 1, 'col'); const bR = seg(12, 3, ne, 2, 2, 'beam'), bL = ext ? null : seg(4, 14, ne, 2, 2, 'beam');
      const vol = r6(pn.vol), M = t => r6(t * pn.vol);
      const panelMat = () => U({ type: 'Hysteretic', args: [M(pn.tauCr), r6(pn.gCr), M(pn.tauN), r6(pn.gN), M(pn.resid * pn.tauN), r6(pn.gU), M(-pn.tauCr), r6(-pn.gCr), M(-pn.tauN), r6(-pn.gN), M(-pn.resid * pn.tauN), r6(-pn.gU), +o.pinchX, +o.pinchY, 0, 0, 0] });
      if (o.jmodel === 'rigid') { N(10, 0, 0); [11, 12, 13, 14].forEach(t => sp.rigid.push([10, t])); }
      else if (o.jmodel === 'Joint2D') { const pm = panelMat(); E('Joint2D', [11, 12, 13, 14, 10, 0, 0, 0, 0, pm, 0]);
        mon('Panel shear distortion γ', 'ele', { ele: et, resp: ['defoANDforce'], idx: 4 }, 'rad'); mon('Panel shear stress τ (MPa)', 'ele', { ele: et, resp: ['defoANDforce'], idx: 9, f: r6(1 / vol) }, 'MPa'); }
      else { // beamColumnJoint: node 1 bottom, 2 right, 3 top, 4 left
        const big = U({ type: 'Elastic', args: [1e9] }), Eh = r6(o.bh * o.Es);
        const bs = (db, ld, nb, depth, height, type) => U({ type: 'BarSlip', args: [o.fc, o.fy, o.Es, o.fu, Eh, db, ld, nb, depth, height, o.bsFlag || 'Strong', type].concat(!o.bsDamage || o.bsDamage === 'default' ? [] : [o.bsDamage, 'MPa']) });   // OpenSees 3.8: damage Damage1 / Damage2 / NoDamage + unit; without them the default damage and unit (MPa when f'c < 1000)
        const col = bs(o.dbC, o.hb, o.nC, o.bc, o.hc, 'column'), top = bs(o.dbB, o.hc, o.nT, o.bb, o.hb, 'beamtop'), bot = bs(o.dbB, o.hc, o.nB, o.bb, o.hb, 'beambot'), pm = panelMat();
        E('beamColumnJoint', [11, 12, 13, 14, col, col, big, bot, top, big, col, col, big, ext ? big : bot, ext ? big : top, big, pm]);
        mon('Panel shear distortion γ', 'ele', { ele: et, resp: ['shearPanel', 'stressStrain'], idx: 1 }, 'rad'); mon('Panel shear stress τ (MPa)', 'ele', { ele: et, resp: ['shearPanel', 'stressStrain'], idx: 0, f: r6(1 / vol) }, 'MPa');
        mon('Bar slip, beam top bars at right face (mm)', 'ele', { ele: et, resp: ['node2BarSlipT', 'stressStrain'], idx: 1 }, 'mm');
        mon('Bar slip, beam bottom bars at right face (mm)', 'ele', { ele: et, resp: ['node2BarSlipB', 'stressStrain'], idx: 1 }, 'mm'); }
      if (o.P) sp.axial.push([2, 0, -o.P * 1000]);
      sp.control = { node: 2, dof: 1 };
      mon('Beam reaction, right support (kN)', 'reac', { nodes: [3], dof: 2, f: 1e-3 }, 'kN'); if (!ext) mon('Beam reaction, left support (kN)', 'reac', { nodes: [4], dof: 2, f: 1e-3 }, 'kN');
      mon('Beam moment at right column face (kNm)', 'ele', { ele: bR[0], resp: ['localForce'], idx: 2, f: -1e-6 }, 'kNm'); if (bL) mon('Beam moment at left column face (kNm)', 'ele', { ele: bL[bL.length - 1], resp: ['localForce'], idx: 5, f: 1e-6 }, 'kNm');
      sp.notes.push(`Joint panel: volume = bj·hc·hb = ${r6(pn.bj)}·${o.hc}·${o.hb} mm³; τcr = ${r6(pn.tauCr)} MPa (0.29√f'c, principal tension cracking), γcr = τcr/G = ${r6(pn.gCr)}; τn = ${r6(pn.tauN)} MPa (${pn.kN}√f'c, ACI 318M-19 Table 18.8.4.3); γ at peak ${pn.gN}, γ at residual ${pn.gU}, residual ${pn.resid}·τn (assumed starting values — calibrate to the test).`);
    }
    if (o.type === 'wall') {
      H = o.H; const ne = Math.max(1, o.nEle | 0), he = o.H / ne, m = Math.max(4, o.m | 0), nb = Math.max(1, Math.round(m * o.lbe / o.lw)), nw = Math.max(1, m - 2 * nb), mm = 2 * nb + nw;
      const w = [], rho = [], be = []; for (let i = 0; i < mm; i++) { const isB = i < nb || i >= nb + nw; w.push(+(isB ? o.lbe / nb : (o.lw - 2 * o.lbe) / nw).toPrecision(12)); rho.push(isB ? +o.rhoB : +o.rhoW); be.push(isB); }
      for (let k = 0; k <= ne; k++) N(k + 1, 0, k * he); sp.fix.push([1, 1, 1, 1]); sp.view.supports.push([0, 0, 'fixed']); sp.view.wall = [o.lw, o.H, o.lbe];
      const kH = +o.kH || r6(S.Ec(o.fc) / 2.4 * o.tw * o.lw / he); let el = [];
      if (o.wmodel === 'SFI_MVLEM') { const cB = U(concCM(o, o.K)), cW = U(concCM(o, 1)), s = U(stMPF(o));
        sp.nd.push({ tag: 1, type: 'FSAM', args: [0.0, s, s, cB, +o.rhoH, +o.rhoB, +o.nu, +o.alfadow] }, { tag: 2, type: 'FSAM', args: [0.0, s, s, cW, +o.rhoH, +o.rhoW, +o.nu, +o.alfadow] });
        for (let k = 1; k <= ne; k++) el.push(E('SFI_MVLEM', [k, k + 1, mm, +o.cR, '-thick', ...w.map(() => +o.tw), '-width', ...w, '-mat', ...be.map(b => b ? 1 : 2)]));
        mon('Shear deformation, base element (mm)', 'ele', { ele: el[0], resp: ['ShearDef'], idx: 0 }, 'mm'); }
      else { const cB = U(conc02(o, o.K)), cW = U(conc02(o, 1)), s = U(st02(o)), sh = U({ type: 'Elastic', args: [kH] });
        for (let k = 1; k <= ne; k++) el.push(E('MVLEM', [0.0, k, k + 1, mm, +o.cR, '-thick', ...w.map(() => +o.tw), '-width', ...w, '-rho', ...rho, '-matConcrete', ...be.map(b => b ? cB : cW), '-matSteel', ...w.map(() => s), '-matShear', sh]));
        mon('Shear deformation, base element (mm)', 'ele', { ele: el[0], resp: ['Shear_Force_Deformation'], idx: 0 }, 'mm');
        mon('Strain, extreme fiber −x (base)', 'ele', { ele: el[0], resp: ['Fiber_Strain'], idx: 0 }, 'strain'); mon('Strain, extreme fiber +x (base)', 'ele', { ele: el[0], resp: ['Fiber_Strain'], idx: mm - 1 }, 'strain');
        sp.notes.push(`MVLEM shear spring: elastic kH = G·tw·lw/h = ${kH} N/mm per element (G = Ec/2.4), m = ${mm} fibers (${nb} per boundary element), c = ${o.cR}.`); }
      mon('Base moment (kNm)', 'reac', { nodes: [1], dof: 3, f: -1e-6 }, 'kNm'); mon('Curvature, base element (1/m)', 'ele', { ele: el[0], resp: ['Curvature'], idx: 0, f: 1000 }, '1/m');
      if (o.P) sp.axial.push([ne + 1, 0, -o.P * 1000]); sp.control = { node: ne + 1, dof: 1 };
    }
    mon('Actuator force (kN)', 'lambda', { f: 1e-3 }, 'kN'); mon('Drift (%)', 'disp', { node: sp.control.node, dof: 1, f: r6(100 / H) }, '%');
    const pth = S.path(o, H); sp.path = pth ? pth.v : []; sp.dense = !!(pth && pth.dense); sp.steps = +o.steps || 800; sp.H = H; if (o.type === 'wall' && o.wmodel === 'SFI_MVLEM') sp.algo = 'KrylovNewton';   // FSAM converges poorly with the full Newton tangent sp.case = 'CYCLIC';
    return sp;
  };
  S.script = (sp) => String(OS.SPECIMEN_PY || '').replace('__SPEC_JSON__', JSON.stringify(sp).replace(/'''/g, "' ' '"));

  // ---------- sketch of the specimen (canvas) ----------
  S.sketch = (cv, sp) => {
    const g = cv.getContext('2d'), W = cv.width, Hh = cv.height; g.fillStyle = '#fff'; g.fillRect(0, 0, W, Hh);
    const xs = sp.nodes.map(n => n[1]), ys = sp.nodes.map(n => n[2]); if (sp.view.wall) { xs.push(-sp.view.wall[0] / 2, sp.view.wall[0] / 2); }
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), sc = Math.min((W - 120) / Math.max(1, x1 - x0), (Hh - 70) / Math.max(1, y1 - y0));
    const X = x => W / 2 + (x - (x0 + x1) / 2) * sc, Y = y => Hh / 2 - (y - (y0 + y1) / 2) * sc;
    g.lineCap = 'round';
    if (sp.view.wall) { const [lw, Hw, lbe] = sp.view.wall; g.fillStyle = '#e7edf5'; g.fillRect(X(-lw / 2), Y(Hw), lw * sc, Hw * sc); g.fillStyle = '#c9d6e8'; g.fillRect(X(-lw / 2), Y(Hw), lbe * sc, Hw * sc); g.fillRect(X(lw / 2 - lbe), Y(Hw), lbe * sc, Hw * sc); g.strokeStyle = '#456'; g.strokeRect(X(-lw / 2), Y(Hw), lw * sc, Hw * sc);
      g.strokeStyle = '#9ab'; sp.nodes.forEach(n => { g.beginPath(); g.moveTo(X(-lw / 2), Y(n[2])); g.lineTo(X(lw / 2), Y(n[2])); g.stroke(); }); }
    sp.view.lines.forEach(([a, b, c, d, k]) => { g.strokeStyle = k === 'col' ? '#1f3b63' : '#2b6cb0'; g.lineWidth = 5; g.beginPath(); g.moveTo(X(a), Y(b)); g.lineTo(X(c), Y(d)); g.stroke(); });
    if (sp.view.panel) { const [w, h, md] = sp.view.panel; g.fillStyle = md === 'rigid' ? '#888' : '#f2b84b'; g.fillRect(X(-w / 2), Y(h / 2), w * sc, h * sc); g.strokeStyle = '#333'; g.lineWidth = 1; g.strokeRect(X(-w / 2), Y(h / 2), w * sc, h * sc); g.fillStyle = '#222'; g.font = '11px sans-serif'; g.textAlign = 'left'; g.fillText(md, X(w / 2) + 6, Y(h / 2) - 4); }
    g.fillStyle = '#333'; g.strokeStyle = '#333'; g.lineWidth = 1.2;
    sp.view.supports.forEach(([x, y, k]) => { const px = X(x), py = Y(y); g.beginPath(); if (k === 'fixed') { g.moveTo(px - 26, py); g.lineTo(px + 26, py); for (let i = -24; i <= 24; i += 8) { g.moveTo(px + i, py); g.lineTo(px + i - 6, py + 7); } }
      else { g.moveTo(px, py); g.lineTo(px - 9, py + 14); g.lineTo(px + 9, py + 14); g.closePath(); if (k === 'roller') { g.moveTo(px - 12, py + 18); g.lineTo(px + 12, py + 18); } } g.stroke(); });
    const c = sp.nodes.find(n => n[0] === sp.control.node), cx = X(c[1]), cy = Y(c[2]);
    g.strokeStyle = '#d9480f'; g.fillStyle = '#d9480f'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(cx - 60, cy); g.lineTo(cx - 8, cy); g.stroke(); g.beginPath(); g.moveTo(cx - 6, cy); g.lineTo(cx - 16, cy - 6); g.lineTo(cx - 16, cy + 6); g.fill(); g.font = '11px sans-serif'; g.textAlign = 'right'; g.fillText('actuator ±Δ', cx - 64, cy + 4);
    if (sp.axial.length) { g.strokeStyle = '#2b8a3e'; g.fillStyle = '#2b8a3e'; g.beginPath(); g.moveTo(cx, cy - 50); g.lineTo(cx, cy - 8); g.stroke(); g.beginPath(); g.moveTo(cx, cy - 4); g.lineTo(cx - 6, cy - 14); g.lineTo(cx + 6, cy - 14); g.fill(); g.textAlign = 'left'; g.fillText(`P = ${r6(-sp.axial[0][2] / 1000)} kN`, cx + 8, cy - 36); }
  };

  // ---------- run (desktop app) / export ----------
  const api = async (path, body) => { const r = await fetch(path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}); if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || r.status); return r.json(); };
  S.run = async (sp, onLog) => {
    const j = await api('/api/run', { name: 'specimen_' + sp.name.replace(/\W+/g, '_'), script: S.script(sp), args: [] }); let since = 0, st;
    for (;;) { await new Promise(r => setTimeout(r, 700)); st = await api(`/api/status?id=${j.id}&since=${since}&ssince=0`); since = st.nlog; (st.log || []).forEach(l => onLog && onLog(l, st)); if (st.state !== 'running') break; }
    const r = await fetch('/api/result?id=' + j.id); if (!r.ok) throw new Error('no results (' + st.state + ')'); return OS.parseResults(await r.text());
  };
  // keep only what the dialog needs
  S.slim = (res) => { const c = res && res.cases && Object.values(res.cases)[0]; if (!c) return null; return { ok: c.ok, msg: c.msg, d: c.curve.disp, f: c.curve.shear, series: c.mon ? c.mon.series : {}, units: c.mon ? c.mon.dof : {}, log: (res.log || []).slice(-20), t: res.meta && res.meta.runtime }; };
  S.csv = (o) => { const r = o.result; if (!r) return ''; const keys = Object.keys(r.series), head = ['step', 'control displacement (mm)', 'actuator force (kN)', ...keys].join(','), n = r.d.length;
    const rows = []; for (let i = 0; i < n; i++) rows.push([i, r6(1000 * r.d[i]), r6(r.f[i]), ...keys.map(k => r.series[k][i] ?? '')].join(',')); return head + '\n' + rows.join('\n'); };

  // ---------- dialog ----------
  S.dialog = () => {
    const h = OS.h, D = OS.Dlg, App = OS.App, m = App.M; m.specimens = m.specimens || [];
    let cur = m.specimens.length ? m.specimens[0] : S.defaults('column'); if (!m.specimens.length) m.specimens.push(cur);
    const body = h('div'), cv = h('canvas', { width: 560, height: 360, style: { width: '100%', border: '1px solid #ddd', borderRadius: '4px' } });
    const ch = h('canvas', { width: 640, height: 400, style: { width: '100%', border: '1px solid #ddd', borderRadius: '4px' } }), ch2 = h('canvas', { width: 640, height: 300, style: { width: '100%', border: '1px solid #ddd', borderRadius: '4px' } });
    const logBox = h('pre', { class: 'rblog', style: { maxHeight: '130px', overflow: 'auto' } }), cmpBox = h('div'), info = h('div', { class: 'small' });
    const vs = { mx: 'control displacement (mm)', my: 'Panel shear stress τ (MPa)' };
    const plotRes = () => {
      const r = cur.result, ser = [], ex = cur.exp ? OS.Lab.readExp(cur.exp, { dUnit: cur.expD, fUnit: cur.expF, flipD: cur.flipD, flipF: cur.flipF, h: ((() => { try { return S.build(cur).H; } catch (e) { return 1000; } })()) / 1000 }) : { d: [], f: [] };
      if (ex.d.length) ser.push({ name: 'Experiment', x: ex.d.map(v => 1000 * v), y: ex.f, color: '#222', w: 1.3 });
      if (r) ser.push({ name: `OpenSees${r.ok ? '' : ' (stopped: ' + r.msg + ')'}`, x: r.d.map(v => 1000 * v), y: r.f, color: '#d9480f', w: 1.7 });
      OS.Lab.plot(ch, ser, { xl: 'control (actuator) displacement (mm)', yl: 'actuator force (kN)' });
      cmpBox.innerHTML = '';
      if (r && ex.d.length > 1) { const cmp = OS.Lab.compare(ex, { d: r.d, f: r.f }); if (cmp) { const tb = h('table', { class: 't' }, h('tr', {}, ...['Quantity', 'Experiment', 'OpenSees', 'Difference (%)'].map(x => h('th', {}, x)))); cmp.rows.forEach(rw => tb.append(h('tr', {}, h('td', { class: 'l' }, rw[0]), ...rw.slice(1).map(v => h('td', {}, v == null ? '—' : (+v).toPrecision(4)))))); cmpBox.append(tb); } }
      if (r) { const keys = Object.keys(r.series), get = k => k === 'control displacement (mm)' ? r.d.map(v => 1000 * v) : k === 'actuator force (kN)' ? r.f : r.series[k];
        if (!get(vs.my)) vs.my = keys.find(k => /τ|moment/i.test(k)) || keys[0]; if (!get(vs.mx)) vs.mx = 'control displacement (mm)';
        const opts = ['control displacement (mm)', 'actuator force (kN)', ...keys], sx = h('select', { onchange: e => { vs.mx = e.target.value; plotRes(); } }, ...opts.map(k => h('option', { value: k }, k))), sy = h('select', { onchange: e => { vs.my = e.target.value; plotRes(); } }, ...opts.map(k => h('option', { value: k }, k)));
        sx.value = vs.mx; sy.value = vs.my; monSel.innerHTML = ''; monSel.append(h('span', { class: 'small' }, 'Monitoring points — x: '), sx, h('span', { class: 'small' }, ' y: '), sy);
        const x = get(vs.mx), y = get(vs.my); if (x && y) OS.Lab.plot(ch2, [{ x, y, color: '#1663c7' }], { xl: vs.mx, yl: vs.my });
        info.textContent = `${r.ok ? 'Completed' : 'Stopped: ' + r.msg} — ${r.d.length - 1} steps${r.t ? `, ${r.t} s` : ''}. Peak force +${r6(Math.max(...r.f))} / ${r6(Math.min(...r.f))} kN.`; }
    };
    const monSel = h('div', { class: 'btns', style: { alignItems: 'center', flexWrap: 'wrap' } });
    const redraw = () => {
      body.innerHTML = ''; let sp = null, err = ''; const noteBox = h('div'), custom = cur.type === 'custom';
      const refresh = () => { sp = null; err = ''; try { sp = S.build(cur); } catch (e) { err = e.message; } noteBox.innerHTML = '';
        noteBox.append(sp ? h('div', { class: 'okbox small' }, ...sp.notes.map(t => h('div', {}, t)), h('div', {}, `${sp.nodes.length} nodes, ${sp.elements.length} elements, protocol ${sp.path.length} target points, max |Δ| = ${r6(Math.max(0, ...sp.path.map(Math.abs)))} mm (${r6(100 * Math.max(0, ...sp.path.map(Math.abs)) / sp.H)} % drift of ${r6(sp.H)} mm). Monitoring points: ${sp.monitors.map(x => x.name).join('; ')}.`)) : h('div', { class: 'err' }, err));
        if (sp && !custom) setTimeout(() => S.sketch(cv, sp), 0); };
      refresh();
      const list = h('select', { onchange: e => { cur = m.specimens[+e.target.value]; redraw(); } }, ...m.specimens.map((s, i) => h('option', { value: i }, `${s.name} (${s.type})`))); list.value = m.specimens.indexOf(cur);
      const addB = (t, lb) => h('button', { class: 'btn', onclick: () => { cur = S.defaults(t); cur.name += ' (' + (m.specimens.length + 1) + ')'; m.specimens.push(cur); redraw(); } }, lb || '+ ' + t);
      const F = [['name', 'Specimen name', 'text']];
      if (cur.type === 'column') F.push(['_h', 'Cantilever column (fixed base, actuator at the top)', 'hdr'], ['L', 'Height to actuator L', 'num', 'mm'], ['b', 'Width b (out of plane)', 'num', 'mm'], ['h', 'Depth h (loading direction)', 'num', 'mm'], ['cov', 'Cover to bar centre', 'num', 'mm'], ['nT', 'Bars on +y face', 'num'], ['nB', 'Bars on −y face', 'num'], ['nS', 'Intermediate bars per side face', 'num'], ['db', 'Bar diameter', 'num', 'mm'], ['nEle', 'Elements along the height', 'num'], ['np', 'Integration points (Lobatto)', 'num'], ['pdelta', 'P-Delta', 'check']);
      if (cur.type === 'joint') F.push(['_h', 'Beam–column joint subassembly (column pinned at the base, beams on rollers, actuator at the column top)', 'hdr'], ['jtype', 'Joint', 'select', ['interior', 'exterior']], ['jmodel', 'Joint model', 'select', S.JMODELS], ['Hc', 'Column height between pins', 'num', 'mm'], ['Lb', 'Beam length, column centre to support', 'num', 'mm'],
        ['bc', 'Column width bc (out of plane)', 'num', 'mm'], ['hc', 'Column depth hc', 'num', 'mm'], ['covC', 'Column cover to bar centre', 'num', 'mm'], ['nC', 'Column bars per face', 'num'], ['dbC', 'Column bar diameter', 'num', 'mm'],
        ['bb', 'Beam width bb', 'num', 'mm'], ['hb', 'Beam depth hb', 'num', 'mm'], ['covB', 'Beam cover to bar centre', 'num', 'mm'], ['nT', 'Beam top bars', 'num'], ['nB', 'Beam bottom bars', 'num'], ['dbB', 'Beam bar diameter', 'num', 'mm'], ['nEle', 'Elements per member', 'num'],
        ['_h', 'Joint panel (empty = automatic; shown in the note below)', 'hdr', null, o => o.jmodel !== 'rigid'], ['bj', 'Effective joint width bj', 'num', 'mm', o => o.jmodel !== 'rigid'], ['tauCr', 'Cracking shear stress τcr', 'num', 'MPa', o => o.jmodel !== 'rigid'], ['tauN', 'Peak shear stress τn', 'num', 'MPa', o => o.jmodel !== 'rigid'],
        ['gN', 'Shear distortion at peak γn', 'num', 'rad', o => o.jmodel !== 'rigid'], ['gU', 'Shear distortion at residual γu', 'num', 'rad', o => o.jmodel !== 'rigid'], ['resid', 'Residual strength / τn', 'num', '', o => o.jmodel !== 'rigid'], ['pinchX', 'Pinching X (Hysteretic)', 'num', '', o => o.jmodel !== 'rigid'], ['pinchY', 'Pinching Y (Hysteretic)', 'num', '', o => o.jmodel !== 'rigid'],
        ['bsFlag', 'Bar slip: bond strength', 'select', ['Strong', 'Weak'], o => o.jmodel === 'BeamColumnJoint'], ['bsDamage', 'Bar slip: damage', 'select', ['default', 'Damage1', 'Damage2', 'NoDamage'], o => o.jmodel === 'BeamColumnJoint']);
      if (cur.type === 'wall') F.push(['_h', 'Cantilever wall (fixed base, actuator at the top)', 'hdr'], ['wmodel', 'Wall model', 'select', S.WMODELS], ['H', 'Height to actuator', 'num', 'mm'], ['lw', 'Wall length lw', 'num', 'mm'], ['tw', 'Thickness tw', 'num', 'mm'], ['lbe', 'Boundary element length (each end)', 'num', 'mm'],
        ['rhoB', 'Vertical steel ratio, boundary elements', 'num'], ['rhoW', 'Vertical steel ratio, web', 'num'], ['rhoH', 'Horizontal steel ratio', 'num', '', o => o.wmodel === 'SFI_MVLEM'], ['m', 'Macro-fibers m', 'num'], ['cR', 'Rotation centre c (0.4 recommended)', 'num'], ['nEle', 'Elements along the height', 'num'],
        ['kH', 'Shear spring stiffness kH (empty = G·tw·lw/h)', 'num', 'N/mm', o => o.wmodel === 'MVLEM'], ['nu', 'FSAM friction coefficient ν', 'num', '', o => o.wmodel === 'SFI_MVLEM'], ['alfadow', 'FSAM dowel coefficient αdow', 'num', '', o => o.wmodel === 'SFI_MVLEM']);
      F.push(['_h', 'Materials', 'hdr'], ['fc', "Concrete f'c", 'num', 'MPa'], ['K', 'Confinement factor of the core / boundary concrete', 'num'], ['ftR', 'Tensile strength / f\'c', 'num'], ['fy', 'Steel fy', 'num', 'MPa'], ['fu', 'Steel fu', 'num', 'MPa'], ['Es', 'Steel Es', 'num', 'MPa'], ['bh', 'Strain-hardening ratio b', 'num'],
        ['_h', 'Loading (laboratory protocol)', 'hdr'], ['P', 'Constant axial load (compression)', 'num', 'kN'], ['protocol', 'Loading protocol', 'select', ['ACI 374.1', 'FEMA 461', 'table', 'history', 'mono']], ['punit', 'Table / history unit', 'select', ['drift%', 'drift', 'mm'], o => ['table', 'history'].includes(o.protocol)],
        ['target', 'Target (drift ratio, or mm when ≥ 0.2)', 'num', '', o => ['ACI 374.1', 'FEMA 461', 'mono'].includes(o.protocol)], ['d0', 'First drift ratio Δ0', 'num', '', o => ['ACI 374.1', 'FEMA 461'].includes(o.protocol)], ['pfac', 'Factor between levels (1.25–1.5)', 'num', '', o => o.protocol === 'ACI 374.1'], ['steps', 'Analysis steps (total)', 'num']);
      if (custom) { const drop = new Set(['fc', 'K', 'ftR', 'fy', 'fu', 'Es', 'bh', 'P']); for (let i = F.length - 1; i >= 0; i--) if (drop.has(F[i][0]) || (F[i][2] === 'hdr' && F[i][1] === 'Materials')) F.splice(i, 1);
        F.splice(1, 0, ['_h', 'Drawn specimen', 'hdr'], ['Hd', 'Height for drift (empty = actuator height above the lowest support)', 'num', 'mm'], ['pdelta', 'P-Delta', 'check']); }
      const form = D.form(cur, F, (k) => custom && k !== 'protocol' ? refresh() : redraw());
      const extra = ['table', 'history'].includes(cur.protocol) ? OS.Lab.caseExtra(cur, redraw) : h('div');
      const expTA = h('textarea', { rows: 5, style: { width: '100%', fontFamily: 'monospace' }, placeholder: 'displacement  force   (or: step  displacement  force)', onchange: e => { cur.exp = e.target.value; plotRes(); } }); expTA.value = cur.exp || '';
      const expF = D.form(cur, [['expD', 'Test displacement unit', 'select', ['mm', 'm', 'drift']], ['expF', 'Test force unit', 'select', ['kN', 'N', 'MN']], ['flipD', 'Reverse displacement sign', 'check'], ['flipF', 'Reverse force sign', 'check']], () => plotRes());
      const status = h('span', { class: 'small muted' });
      const runB = h('button', { class: 'btn pri', onclick: async () => { if (!sp) return; if (!(OS.Local && OS.Local.ok)) return OS.say('Running needs the desktop app (local OpenSees). Use "Export .py", run it with Python, then "Import results…".');
        runB.disabled = true; logBox.textContent = ''; status.textContent = 'running…';
        try { const res = await S.run(sp, (l, st) => { if (!/^@@/.test(l)) logBox.textContent += l + '\n'; logBox.scrollTop = 1e9; status.textContent = st.progress && st.progress.total != null ? `running… ${Math.round(100 * st.progress.total)} %` : 'running…'; }); cur.result = S.slim(res); status.textContent = 'done'; plotRes(); }
        catch (e) { status.textContent = 'failed: ' + e.message; } runB.disabled = false; } }, '▶ Run specimen');
      body.append(h('div', { class: 'btns', style: { alignItems: 'center', flexWrap: 'wrap' } }, h('b', {}, 'Specimen: '), list, addB('column'), addB('joint'), addB('wall'), addB('custom', '+ draw your own'),
        custom ? null : h('button', { class: 'btn', title: 'Copy this template into a drawing you can edit freely', onclick: () => { cur = S.toCustom(cur); m.specimens.push(cur); redraw(); } }, 'Edit as drawing'),
        h('button', { class: 'btn', onclick: () => { if (m.specimens.length < 2) return; m.specimens.splice(m.specimens.indexOf(cur), 1); cur = m.specimens[0]; redraw(); } }, 'Delete')),
        custom ? S.editor(cur, refresh) : null,
        h('div', { style: { display: 'grid', gridTemplateColumns: 'minmax(330px,1fr) minmax(300px,1fr)', gap: '14px' } }, h('div', {}, form, extra), h('div', {}, custom ? null : cv,
          noteBox,
          h('div', { class: 'btns', style: { alignItems: 'center', flexWrap: 'wrap' } }, runB, status,
            h('button', { class: 'btn', onclick: () => sp && App.download(sp.name.replace(/\W+/g, '_') + '.py', S.script(sp), 'text/x-python') }, 'Export .py'),
            h('button', { class: 'btn', onclick: () => App.pickFile('.json', t => { try { cur.result = S.slim(OS.parseResults(t)); plotRes(); } catch (e) { OS.say('Invalid results file: ' + e.message); } }) }, 'Import results…'),
            h('button', { class: 'btn', onclick: () => cur.result ? App.download(sp.name.replace(/\W+/g, '_') + '_monitors.csv', S.csv(cur), 'text/csv') : OS.say('Run the specimen first.') }, 'Export monitors (CSV / Excel)')), logBox,
          h('h4', {}, 'Hysteresis — actuator force vs displacement (with the experiment when given)'), ch, info, cmpBox, monSel, ch2)),
        h('details', {}, h('summary', {}, 'Experiment (paste columns from Excel or import CSV)'), expF, expTA, h('div', { class: 'btns' }, h('button', { class: 'btn', onclick: () => App.pickFile('.csv,.txt,.dat', t => { cur.exp = t; expTA.value = t; plotRes(); }) }, 'Import CSV / TXT…'))),
        h('div', { class: 'note' }, 'Model units N, mm, MPa; results in kN, mm and the units shown. Joint panel spring: moment = τ·(bj·hc·hb) against shear distortion γ (Hysteretic backbone: cracking, peak, residual). beamColumnJoint (Lowes & Altoontash): BarSlip springs from f\'c, fy, Es, fu, Eh = b·Es, bar diameter, anchorage length (beam bars: hc, column bars: hb), number of bars, member width and depth; interface shear springs rigid. Joint2D: rigid interfaces, panel spring only. MVLEM: Concrete02 / Steel02 fibers and an elastic shear spring; SFI_MVLEM: FSAM panels (ConcreteCM, SteelMPF) with shear–flexure interaction. A layered-shell wall specimen can be modelled in the 3D model with the cyclic protocol and a control joint.'));
      setTimeout(plotRes, 0);
    };
    redraw();
    D.open('Laboratory specimen 2D (column, beam–column joint, wall)', body, [h('button', { class: 'btn', onclick: () => D.cancel() }, 'Cancel'), h('button', { class: 'btn pri', onclick: () => D.close() }, 'OK')], 'min(1250px,98vw)');
  };
})(typeof window !== 'undefined' ? window : globalThis);
