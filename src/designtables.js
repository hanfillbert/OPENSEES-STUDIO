/* OpenSees Studio — design tables (roadmap phase T3): design preferences and member design data, design load combinations,
   design forces per member type, steel envelopes, concrete beam flexure / shear envelopes, column P–M–M and shear envelopes,
   and the beam–column joint shear check of ACI 318-19 §18.8 (special moment frames).
   Units: kN, kNm, m in tables; sections mm, materials MPa (N, mm inside the formulas). */
(function (G) {
  const OS = G.OS, T = OS.Tables, DS = OS.Design;
  if (!T || !T.add || !DS) return;
  const M = () => OS.App.M, TOL = 1e-3;
  const fix = (v, d = 2) => (v == null || !isFinite(v) ? '' : +(+v).toFixed(d));
  const matOf = (m, n) => m.materials.find(x => x.name === n) || {};
  const secOf = (m, n) => m.frameSections.find(s => s.name === n);
  const sysOf = m => { const s = (m.settings || {}).seismic, sy = s && OS.ComboGen ? OS.ComboGen.system(s.system) : null; return sy ? `${sy[1]} (R ${s.R}, Ω0 ${s.Omega0}, Cd ${s.Cd})` : 'not set (checks follow the special moment frame rules)'; };
  const COMP = ['P', 'V2', 'V3', 'T', 'M2', 'M3'], yn = b => b ? 'yes' : 'no';

  // ======================= DESIGN DEFINITION DATA =======================
  T.add('Design', 'Design Definition Data', 'Concrete frame design preferences (ACI 318-19)', ({ m }) => ({ head: ['Item', 'Value', 'Reference'], rows: [
    ['Design code', 'ACI 318-19 (identical to SNI 2847:2019)', ''], ['Seismic system', sysOf(m), 'Define › Seismic Design Data'],
    ['φ flexure, tension-controlled', 0.9, 'Table 21.2.1, 21.2.2'], ['φ compression-controlled (tied)', 0.65, 'Table 21.2.2'], ['φ shear and torsion', 0.75, 'Table 21.2.1'], ['φ joint shear (special moment frames)', 0.85, '§21.2.4.4'], ['Joint shear strength', 'c·λ·√f′c·Aj, c from Table 18.8.4.3', '§18.8.4'],
    ['Probable strength Mpr', '1.25 fy, φ = 1', '§18.6.5.1, §18.7.6.1'], ['Strong column – weak beam', 'ΣMnc ≥ 1.2 ΣMnb', '§18.7.3.2'], ['Concrete strain εcu', 0.003, '§22.2.2.1'], ['Es (MPa)', 200000, '§20.2.2.2'],
    ['Beam ρ max', 0.025, '§18.6.3.1'], ['Column ρ', '0.01 – 0.06', '§18.7.4.1'], ['Cracked section stiffness', 'section property modifiers (Frame assignments: property modifiers)', 'Table 6.6.3.1.1'],
    ['Design forces', 'chosen load combinations (Show Tables › Select Combos), else the linear load cases', '']], note: 'Values used by the program’s concrete checks; they are fixed in this version.' }));
  T.add('Design', 'Design Definition Data', 'Steel frame design preferences (AISC 360-16)', ({ m }) => ({ head: ['Item', 'Value', 'Reference'], rows: [
    ['Design code', 'AISC 360-16 LRFD (identical to SNI 1729:2020)', ''], ['Seismic system', sysOf(m), 'Define › Seismic Design Data'],
    ['φ compression', 0.9, '§E1'], ['φ tension (yielding)', 0.9, '§D2'], ['φ flexure', 0.9, '§F1'], ['φ shear', '1.0 rolled I webs h/tw ≤ 2.24√(E/Fy), else 0.9', '§G2.1'],
    ['Effective length factor K', 1, 'Appendix 7 (direct analysis: K = 1)'], ['Unbraced length for LTB Lb', 'member length', '§F2'], ['Cb', 1, '§F1 (conservative)'],
    ['Second-order effects', (m.settings || {}).pdelta ? 'B2 from P-Δ in the analysis; B1 = Cm/(1 − Pr/Pe1)' : 'B1 only — turn on P-Δ for B2', 'Appendix 8'],
    ['Expected yield Ry', 'material Ry, else 1.5 (Fy ≤ 250 MPa) / 1.1', 'AISC 341-16 Table A3.2'], ['Moment connections', 'RBS / WUF-W per section', 'AISC 358-16']], note: 'Values used by the program’s steel checks; they are fixed in this version.' }));
  const memLen = (m, f) => { const N = id => m.nodes.find(n => n.id === id), a = N(f.i), b = N(f.j); return a && b ? Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) : 0; };
  T.add('Design', 'Design Definition Data', 'Concrete beam design data per member (ACI 318-19)', ({ m }) => ({ head: ['Beam', 'Section', "f'c (MPa)", 'fy (MPa)', 'L (m)', 'Column depth at I (mm)', 'Column depth at J (mm)', 'Clear span ln (m)', 'Cover (mm)'],
    rows: m.frames.filter(f => f.kind === 'Beam').map(f => { const s = secOf(m, f.sec); if (!s || s.shape !== 'RectRC') return null; const mi = DS.memberInfo(f.id), L = mi.L / 1000;
      return [f.id, s.name, +matOf(m, s.mat).fc || 30, +matOf(m, s.rebarMat).fy || 420, fix(L, 3), mi.hcI, mi.hcJ, fix(Math.max(0.5 * L, L - (mi.hcI + mi.hcJ) / 2000), 3), s.cover]; }).filter(Boolean),
    note: 'Derived from the model (no per-member overwrites in this version): ln = L − ½(column depths at both ends), ≥ ½L.' }), { idCol: 0 });
  T.add('Design', 'Design Definition Data', 'Concrete column design data per member (ACI 318-19)', ({ m }) => ({ head: ['Column', 'Section', "f'c (MPa)", 'fy (MPa)', 'L (m)', 'Beam depth at top (mm)', 'lu (m)', 'k', 'Second-order'],
    rows: m.frames.filter(f => f.kind === 'Column').map(f => { const s = secOf(m, f.sec); if (!s || !/RectRC|CircRC/.test(s.shape)) return null; const mi = DS.memberInfo(f.id), L = mi.L / 1000, hb = Math.max(mi.hbI || 0, mi.hbJ || 0);
      return [f.id, s.name, +matOf(m, s.mat).fc || 30, +matOf(m, s.rebarMat).fy || 420, fix(L, 3), hb, fix(L - hb / 1000, 3), 1, (m.settings || {}).pdelta ? 'P-Δ in analysis' : 'nonsway magnification §6.6.4.5']; }).filter(Boolean) }), { idCol: 0 });
  T.add('Design', 'Design Definition Data', 'Steel frame design data per member (AISC 360-16)', ({ m }) => ({ head: ['Frame', 'Type', 'Section', 'Fy (MPa)', 'Fu (MPa)', 'Ry', 'L (m)', 'K', 'Lb (m)', 'Cb', 'Connection'],
    rows: m.frames.map(f => { const s = secOf(m, f.sec); if (!s || !DS.steelGeo(s)) return null; const mt = matOf(m, s.mat), Fy = +mt.fy || 250, L = memLen(m, f);
      return [f.id, f.kind, s.name, Fy, +mt.fu || '', +mt.Ry || (Fy <= 250 ? 1.5 : 1.1), fix(L, 3), 1, fix(L, 3), 1, s.shape === 'ISteel' ? (s.conn || 'none') : '']; }).filter(Boolean) }), { idCol: 0 });
  T.add('Design', 'Design Definition Data', 'Design load combinations', ({ R, m }) => { const { sets, src } = DS.loadSets(R), keys = [...new Set(sets.map(s => s.key))];
    return { head: ['Combination / case', 'Kind', 'Definition', 'Used for'], rows: keys.map(k => { const c = (m.combos || []).find(x => x.name === k); return [k, c ? c.type : 'Load case', c ? (c.items || []).map(i => `${i.sf}·${i.c}`).join(' + ') : '', 'concrete and steel frame design']; }),
      note: src === 'combos' ? 'The combinations chosen with Select Combos (all, when none chosen) and present in the results.' : 'No combination in the results: the linear load cases are used.' }; }, { needsR: true });

  // ======================= DESIGN FORCES =======================
  const byObj = R => DS.byObject(R);
  const designForces = (kind) => ({ R, m }) => { const { sets } = DS.loadSets(R), n = R.nst || 3, rows = [];
    byObj(R).forEach((els, fid) => { if (els[0].kind !== kind) return; const es = els.slice().sort((a, b) => (a.seg || 0) - (b.seg || 0)); const f = m.frames.find(x => x.id === fid), st = f ? T.storyName(m, Math.max(...[f.i, f.j].map(id => (m.nodes.find(q => q.id === id) || {}).z))) : '';
      sets.forEach(ls => { let x0 = 0; es.forEach(e => { const F = ls.F[e.tag]; if (F) for (let k = 0; k < n; k++) rows.push([st, fid, els[0].sec, ls.key, ls.sd.toUpperCase(), fix(x0 + e.L * k / (n - 1), 3), ...COMP.map((c, q) => F[q * n + k])]); x0 += +e.L || 0; }); }); });
    return { head: ['Story', kind, 'Section', 'Combination', 'Value', 'Station from I (m)', 'P (kN)', 'V2 (kN)', 'V3 (kN)', 'T (kNm)', 'M2 (kNm)', 'M3 (kNm)'], rows, note: 'Forces of the design combinations at the output stations along the member (all its analysis elements), local axes; P + = tension.' }; };
  T.add('Design', 'Design Forces', 'Design forces: beams', designForces('Beam'), { needsR: true, idCol: 1, story: (r, st) => r[0] === st });
  T.add('Design', 'Design Forces', 'Design forces: columns', designForces('Column'), { needsR: true, idCol: 1, story: (r, st) => r[0] === st });
  T.add('Design', 'Design Forces', 'Design forces: braces', designForces('Brace'), { needsR: true, idCol: 1, story: (r, st) => r[0] === st });

  // ======================= STEEL ENVELOPES =======================
  const steelEnv = (kind) => ({ R, m }) => { const { sets } = DS.loadSets(R), n = R.nst || 3, rows = [];
    byObj(R).forEach((els, fid) => { const f0 = els[0]; if (f0.kind !== kind) return; const s = secOf(m, f0.sec); if (!s) return; const g = DS.steelGeo(s); if (!g) return;
      const mt = matOf(m, s.mat), L = els.reduce((a, e) => a + (+e.L || 0), 0) * 1000, st = DS.steelStrength(g, +mt.fy || 250, +mt.E || 200000, L), dem = DS.steelDemand(els, sets, n), w = DS.steelRatio(st, dem);
      const pk = (arr, f) => { let b = { v: 0, k: '' }; dem.forEach(d => d[arr].forEach(v => { if (f(v) > f(b.v)) b = { v, k: d.k }; })); return b; };
      const pc = pk('N', v => -v), pt = pk('N', v => v), m3 = pk('M3', Math.abs), m2 = pk('M2', Math.abs), v2 = pk('V2', Math.abs);
      rows.push([fid, s.name, fix(L / 1000, 3), fix(Math.min(0, pc.v), 1), pc.v < 0 ? pc.k : '', fix(Math.max(0, pt.v), 1), pt.v > 0 ? pt.k : '', fix(m3.v), m3.k, fix(m2.v), m2.k, fix(v2.v, 1), v2.k, fix(st.phiPc, 0), fix(st.phiMx, 1), fix(st.phiV, 0), fix(w.r, 3), w.eq || '', w.k || '', w.r <= 1 ? 'OK' : 'NOT OK']); });
    return { head: [kind, 'Section', 'L (m)', 'Max compression (kN)', 'combo', 'Max tension (kN)', 'combo', 'M3 at max |M3| (kNm)', 'combo', 'M2 at max |M2| (kNm)', 'combo', 'V2 at max |V2| (kN)', 'combo', 'φPn comp. (kN)', 'φMn3 (kNm)', 'φVn (kN)', 'D/C ratio', 'Equation', 'Governing combo', 'Check'], rows,
      note: 'Envelope of the design combinations over all stations; the D/C ratio is the governing H1-1 / G2 value of Steel design: frames (incl. B1).' }; };
  T.add('Design', 'Steel Frame Design Output', 'Steel beam envelope (AISC 360-16)', steelEnv('Beam'), { needsR: true, idCol: 0 });
  T.add('Design', 'Steel Frame Design Output', 'Steel column envelope (AISC 360-16)', steelEnv('Column'), { needsR: true, idCol: 0 });
  T.add('Design', 'Steel Frame Design Output', 'Steel brace envelope (AISC 360-16)', steelEnv('Brace'), { needsR: true, idCol: 0 });

  // ======================= CONCRETE BEAM ENVELOPES =======================
  // station values of one beam member: [{x, M3: [..per set], V2: [...]}] at the I end, the middle and the J end
  const beamStations = (R, els, sets, n) => { const es = els.slice().sort((a, b) => (a.seg || 0) - (b.seg || 0)), Ltot = es.reduce((a, e) => a + (+e.L || 0), 0), pts = [];
    let x0 = 0; es.forEach(e => { for (let k = 0; k < n; k++) pts.push({ x: x0 + e.L * k / (n - 1), e, k }); x0 += +e.L || 0; });
    const near = x => pts.reduce((b, p) => Math.abs(p.x - x) < Math.abs(b.x - x) ? p : b, pts[0]);
    return [['I end', near(0)], ['Middle', near(Ltot / 2)], ['J end', near(Ltot)]].map(([lab, p]) => { let mp = { v: 0, k: '' }, mn = { v: 0, k: '' }, vu = { v: 0, k: '' };
      sets.forEach(ls => { const F = ls.F[p.e.tag]; if (!F) return; const M3 = F[5 * n + p.k], V2 = Math.abs(F[n + p.k]); if (M3 > mp.v) mp = { v: M3, k: ls.key }; if (M3 < mn.v) mn = { v: M3, k: ls.key }; if (V2 > vu.v) vu = { v: V2, k: ls.key }; });
      return { lab, x: p.x, mp, mn, vu }; }); };
  T.add('Design', 'Concrete Frame Design Output', 'Concrete beam flexure envelope (ACI 318-19)', ({ R, m }) => { const { sets } = DS.loadSets(R), n = R.nst || 3, rows = [];
    byObj(R).forEach((els, fid) => { const f0 = els[0], s = secOf(m, f0.sec); if (!s || s.shape !== 'RectRC' || f0.kind !== 'Beam') return; const fc = +matOf(m, s.mat).fc || 30, fy = +matOf(m, s.rebarMat).fy || 420, info = { L: 1000, hcI: 0, hcJ: 0 };
      beamStations(R, els, sets, n).forEach(p => { const o = DS.beamCheck(s, fc, fy, { Mpos: p.mp.v, Mneg: p.mn.v, Vu: 0, Tu: 0, Vg: 0 }, info);
        rows.push([fid, s.name, p.lab, fix(p.x, 3), fix(p.mn.v), p.mn.k, fix(p.mp.v), p.mp.k, Math.round(o.reqT), Math.round(o.AsT), Math.round(o.reqB), Math.round(o.AsB), fix(o.phiMnT, 1), fix(o.phiMnB, 1), (o.reqT <= o.AsT + 0.5 && o.reqB <= o.AsB + 0.5) ? 'OK' : 'NOT OK']); }); });
    return { head: ['Beam', 'Section', 'Location', 'Station (m)', 'Mu− (kNm)', 'combo', 'Mu+ (kNm)', 'combo', 'As req top (mm²)', 'As prov. top (mm²)', 'As req bottom (mm²)', 'As prov. bottom (mm²)', 'φMn− (kNm)', 'φMn+ (kNm)', 'Check'], rows,
      note: 'ACI 318-19 §9.5, §22.2: As required for the moment at the station (incl. As,min §9.6.1 or 4/3 As req); provided steel from the section bars (whole member). Stations at the analysis output points nearest to the ends and the middle.' }; }, { needsR: true, idCol: 0 });
  T.add('Design', 'Concrete Frame Design Output', 'Concrete beam shear envelope (ACI 318-19)', ({ R, m }) => { const { sets } = DS.loadSets(R), n = R.nst || 3, rows = [], gfac = DS.gravitySets(R);
    byObj(R).forEach((els, fid) => { const f0 = els[0], s = secOf(m, f0.sec); if (!s || s.shape !== 'RectRC' || f0.kind !== 'Beam') return; const fc = +matOf(m, s.mat).fc || 30, fy = +matOf(m, s.rebarMat).fy || 420;
      const dm = DS.beamDemand(R, els, fid, sets, n, gfac);
      beamStations(R, els, sets, n).filter(p => p.lab !== 'Middle').forEach(p => { const o = DS.beamCheck(s, fc, fy, { Mpos: 0, Mneg: 0, Vu: p.vu.v, Tu: dm.tu.v, Vg: dm.Vg }, dm.info);
        rows.push([fid, s.name, p.lab, fix(p.vu.v, 1), p.vu.k, fix(dm.Vg, 1), fix(o.Ve, 1), o.VcE === 0 ? 0 : fix(o.Vc, 1), fix(Math.max(o.avsReq, o.avsReqE), 3), fix(2 * o.atsReq, 3), fix(o.avsProv, 3), Math.floor(o.sMaxH), o.sp, fix(o.phiVnE, 1), o.transReq <= o.avsProv + 1e-9 && o.sp <= o.sMaxH ? 'OK' : 'NOT OK']); }); });
    return { head: ['Beam', 'Section', 'Location', 'Vu (kN)', 'combo', 'Vg 1.2D+1.0L (kN)', 'Ve capacity (kN)', 'Vc used (kN)', 'Av/s req (mm²/mm)', '2At/s req (mm²/mm)', 'Av/s prov. (mm²/mm)', 's max hinge zone (mm)', 's prov. (mm)', 'φVn with Vc used (kN)', 'Check'], rows,
      note: 'ACI 318-19 §18.6.5 (Ve = ΣMpr/ln + Vg, Vc = 0 when the sway shear ≥ ½Ve), §22.5, torsion §22.7 (member Tu). Same rules as Concrete design: beams, per end.' }; }, { needsR: true, idCol: 0 });

  // ======================= CONCRETE COLUMN ENVELOPES (projections of the column check) =======================
  const pick = (o, cols, note) => { const ix = cols.map(c => o.head.indexOf(c)); return { head: cols, rows: (o.rows || []).map(r => ix.map(i => i < 0 ? '' : r[i])), note }; };
  T.add('Design', 'Concrete Frame Design Output', 'Concrete column P–M–M envelope (ACI 318-19)', ({ R }) => pick(DS.concreteColumns(R), ['Column', 'Section', 'Governing combo', 'Pu (kN, + comp.)', 'Mu2 (kNm)', 'Mu3 (kNm)', 'φMn2 at Pu (kNm)', 'φMn3 at Pu (kNm)', 'φ', 'φPn,max (kN)', 'ρ (%)', 'P–M–M ratio', 'Check'],
    'Governing station and combination of the P–M–M check (strain compatibility, §22.2; Mu2/φMn2 + Mu3/φMn3).'), { needsR: true, idCol: 0 });
  T.add('Design', 'Concrete Frame Design Output', 'Concrete column shear envelope (ACI 318-19)', ({ R }) => pick(DS.concreteColumns(R), ['Column', 'Section', 'Vu max (kN)', 'Mpr (kNm)', 'Ve (kN)', 'Vc (kN)', 'φVn (kN)', 's max lo (mm)', 'shear ratio', 'Check'],
    'ACI 318-19 §18.7.6: Ve = 2Mpr/lu ≥ analysis shear; Vc = 0 if Pu < Ag·f′c/20.'), { needsR: true, idCol: 0 });

  // ======================= BEAM–COLUMN JOINTS, ACI 318-19 §18.8 =======================
  // o: { bc (column width ⟂ shear), hc (column depth ∥ shear), fc, beams: [{ side: −1|+1, b, AsT, AsB, d, fy, db }], continuous (column §15.2.6),
  //      beamCont (beams on both sides in the shear direction, §15.2.7), confined (two transverse beams with b ≥ ¾ face width, §15.2.8), lcA, lcB (m) }
  // Vj = max over the two sway senses of 1.25fy(As1 + As2) − Vcol (§18.8.2.1), Vcol = ΣMpr/lc with lc = ½(lc above + lc below) (½ lc below at a top joint);
  // Vn = c·λ·√f′c·Aj, Table 18.8.4.3 coefficients in psi units: column continuous 20 / 15 / 15 / 12, other 15 / 12 / 12 / 8 (beam continuous & confined /
  // beam continuous / confined / neither), converted to MPa with ×0.083 (√psi → √MPa); φ = 0.85 (§21.2.4.4); Aj = hc × min(bc, b + hc) (b + 2x = bc for a concentric beam).
  DS.jointCoef = (continuous, beamCont, confined) => (continuous ? [[12, 15], [15, 20]] : [[8, 12], [12, 15]])[beamCont ? 1 : 0][confined ? 1 : 0];
  DS.jointShear = (o) => {
    const fc = o.fc, sense = (sg) => { let T_ = 0, Mpr = 0; o.beams.forEach(bm => { const top = bm.side === sg, As = top ? bm.AsT : bm.AsB, f = 1.25 * bm.fy, a = As * f / (0.85 * fc * bm.b);
      T_ += As * f / 1000; Mpr += As * f * (bm.d - a / 2) / 1e6; }); return { T: T_, Mpr }; };
    const lc = o.continuous ? (o.lcA + o.lcB) / 2 : o.lcB / 2, ss = [sense(1), sense(-1)].map(s => Object.assign(s, { Vcol: lc > 0 ? s.Mpr / lc : 0, Vj: s.T - (lc > 0 ? s.Mpr / lc : 0) }));
    const g = ss[0].Vj >= ss[1].Vj ? ss[0] : ss[1], bw = Math.max(0, ...o.beams.map(bm => bm.b)), be = Math.min(o.bc, bw + o.hc), Aj = o.hc * be;
    const cpsi = DS.jointCoef(!!o.continuous, !!o.beamCont, !!o.confined), gam = cpsi * 0.083, phiVn = 0.85 * gam * Math.sqrt(fc) * Aj / 1000;
    const dbMax = Math.max(0, ...o.beams.map(bm => bm.db || 0));
    return { T: g.T, Mpr: g.Mpr, Vcol: g.Vcol, Vj: g.Vj, be, Aj, cpsi, gam, phiVn, ratio: phiVn > 0 ? g.Vj / phiVn : Infinity, hcMin: 20 * dbMax, okDev: o.hc >= 20 * dbMax };
  };
  T.add('Design', 'Concrete Frame Design Output', 'Concrete joint design summary (ACI 318-19 §18.8)', ({ m }) => {
    const P = id => m.nodes.find(n => n.id === id), rows = [];
    m.nodes.forEach(nd => {
      const at = m.frames.filter(f => f.i === nd.id || f.j === nd.id), other = f => P(f.i === nd.id ? f.j : f.i);
      const below = at.find(f => f.kind === 'Column' && other(f) && other(f).z < nd.z - TOL), above = at.find(f => f.kind === 'Column' && other(f) && other(f).z > nd.z + TOL);
      if (!below) return; const cs = secOf(m, below.sec); if (!cs || cs.shape !== 'RectRC') return;
      const beams = at.filter(f => f.kind === 'Beam').map(f => ({ f, o: other(f), s: secOf(m, f.sec) })).filter(q => q.o && q.s && q.s.shape === 'RectRC' && Math.abs(q.o.z - nd.z) < 0.05);
      if (!beams.length) return;
      const ax = OS.frameAxes([P(below.i).x, P(below.i).y, P(below.i).z], [P(below.j).x, P(below.j).y, P(below.j).z], 'Column', below.angle), hAlongX = Math.abs(ax.y[0]) > 0.7;
      const dimAlong = d => (d === 'X') === hAlongX ? [cs.h, cs.b] : [cs.b, cs.h];   // [hc ∥ shear, bc ⟂ shear]
      const fc = +matOf(m, cs.mat).fc || 30, lcB = Math.abs(nd.z - other(below).z), lcA = above ? Math.abs(other(above).z - nd.z) : 0;
      const dirOf = q => Math.abs(q.o.x - nd.x) > Math.abs(q.o.y - nd.y) ? 'X' : 'Y';
      const sides = (d, wide) => new Set(beams.filter(q => dirOf(q) === d && (!wide || +q.s.b >= 0.75 * dimAlong(d === 'X' ? 'Y' : 'X')[0])).map(q => Math.sign(d === 'X' ? q.o.x - nd.x : q.o.y - nd.y))).size;   // a beam in direction d frames into the face whose width is the column dimension ∥ the other direction
      ['X', 'Y'].forEach(d => { const bs = beams.filter(q => dirOf(q) === d); if (!bs.length) return; const [hc, bc] = dimAlong(d);
        const bm = bs.map(q => { const fyb = +matOf(m, q.s.rebarMat).fy || 420, fcb = +matOf(m, q.s.mat).fc || fc, c = DS.beamCheck(q.s, fcb, fyb, { Mpos: 0, Mneg: 0, Vu: 0, Tu: 0, Vg: 0 }, { L: 1000, hcI: 0, hcJ: 0 });
          return { side: Math.sign(d === 'X' ? q.o.x - nd.x : q.o.y - nd.y), b: +q.s.b, AsT: c.AsT, AsB: c.AsB, d: c.d, fy: fyb, db: +q.s.dia || 0, id: q.f.id }; });
        const tr = d === 'X' ? 'Y' : 'X', beamCont = sides(d, false) === 2, confined = sides(tr, true) === 2;
        const r = DS.jointShear({ bc, hc, fc, beams: bm, continuous: !!above, beamCont, confined, lcA, lcB });
        rows.push([nd.id, nd.x, nd.y, nd.z, T.storyName(m, nd.z), d, bm.map(b => b.id).join(', '), above ? 'continuous' : 'top (not continuous)', yn(beamCont), yn(confined), `${r.cpsi} (${fix(r.gam, 3)})`,
          hc, fix(r.be, 0), fix(r.Aj / 1e6, 4), fix(r.T, 1), fix(r.Mpr, 1), fix(r.Vcol, 1), fix(r.Vj, 1), fix(r.phiVn, 1), fix(r.ratio, 3), r.okDev ? 'OK' : `hc < 20db = ${r.hcMin} mm`, r.ratio <= 1 && r.okDev ? 'OK' : 'NOT OK']); });
    });
    return { head: ['Joint', 'X (m)', 'Y (m)', 'Z (m)', 'Story', 'Shear direction', 'Beams', 'Column', 'Beams on both sides', 'Confined by 2 transverse beams', 'Coefficient psi (MPa)', 'hc (mm)', 'Effective width (mm)', 'Aj (m²)', 'T = 1.25fy·As (kN)', 'ΣMpr (kNm)', 'Vcol (kN)', 'Vj (kN)', 'φVn (kN)', 'Vj/φVn', 'hc ≥ 20db (§18.8.2.3)', 'Check'], rows,
      note: 'ACI 318-19 §18.8 for special moment frames (identical to SNI 2847:2019). Joint shear Vj = 1.25fy(As,top of one beam + As,bottom of the other) − Vcol for the worse sway sense (§18.8.2.1); ' +
        'Vcol = ΣMpr/lc with inflection points at column mid-height (lc = ½(story height above + below), or ½ the height below at a top joint) — a common simplification, not a code formula. ' +
        'φVn = 0.85·c·√f′c·Aj (§21.2.4.4, Table 18.8.4.3, λ = 1): c = 20 / 15 / 15 / 12 √psi with a column continuous above, 15 / 12 / 12 / 8 at a top joint (beams on both sides and confined / beams on both sides / confined / neither), ×0.083 for MPa. ' +
        'Beam continuity (§15.2.7) taken as beams on both sides in the shear direction; confinement (§15.2.8) as two transverse beams each ≥ ¾ of the column face width (their extension and reinforcement are not checked). Aj = hc × min(bc, b + hc) for concentric beams (§18.8.4.3). ' +
        'Slab bars, eccentric beams, transverse joint reinforcement (§18.8.3) and anchorage lengths (§18.8.5) are not checked. Joint and column use the column below the joint.' };
  }, { needsR: false, idCol: 0, story: (r, st) => r[4] === st });
})(typeof window !== 'undefined' ? window : globalThis);
