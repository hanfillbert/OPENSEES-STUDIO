/* OpenSees Studio — member design checks from the analysis results (load combinations).
   Concrete frames: SNI 2847:2019 (= ACI 318-19), rectangular RC beams and columns (special moment frames, SRPMK):
     flexure, shear (incl. capacity design Ve from Mpr), torsion, P–M–M, slenderness (moment magnification), ρ limits.
   Steel frames: SNI 1729:2020 (= AISC 360-16, LRFD), I, box and pipe sections:
     local buckling class (Table B4.1), E3/E7 compression (Q factors), D2 tension, F2/F3/F6/F7/F8 flexure, G2 shear,
     H1-1 interaction with B1 (Appendix 8; B2 = P-Δ in the analysis or flagged).
   Forces: frame stations of every chosen combination (or the linear cases when no combination exists), envelope MAX / MIN.
   Units in: kN, kNm, sections mm, materials MPa (N, mm inside the formulas). */
(function (G) {
  const OS = G.OS;
  const M = () => OS.App.M;
  const DS = OS.Design = {};
  const matOf = (m, n) => m.materials.find(x => x.name === n) || {};
  const comp = (F, k, n) => F.slice(k * n, k * n + n);
  const fix = (v, d = 2) => (v == null || !isFinite(v) ? '' : +(+v).toFixed(d));

  // ---------- loads ----------
  DS.loadSets = (R) => {
    const S = (OS.Tables && OS.Tables.st) ? OS.Tables.st : {}, combos = Object.keys(R.combos || {});
    // default (no combinations chosen): every combination except the generated overstrength (Ω0) and service sets — those are for special checks / drift
    const special = new Set(((OS.App && OS.App.M && OS.App.M.combos) || []).filter(c => c.set === 'overstrength' || c.set === 'service').map(c => c.name));
    let keys = (S.combos || combos.filter(k => !special.has(k))).filter(k => combos.includes(k)), src = 'combos';
    if (!keys.length) { keys = Object.keys(R.cases).filter(k => R.cases[k].forces && /Linear|Response/.test(R.cases[k].caseType || '')); src = 'cases'; }
    const out = []; keys.forEach(k => { const r = (R.combos || {})[k] || R.cases[k]; if (!r || !r.forces) return; Object.keys(r.forces).forEach(sd => out.push({ key: k, sd, F: r.forces[sd] })); });
    return { sets: out, src };
  };
  // gravity forces 1.2D + 1.0L (capacity-design shear Ve = ΣMpr/ln + Vg): linear cases whose patterns are all Dead/SuperDead (D) or Live (L)
  DS.gravitySets = (R) => {
    const m = M(), pt = {}; m.patterns.forEach(p => { pt[p.name] = p.type; });
    const fac = []; m.cases.forEach(c => { if (c.type !== 'LinearStatic' || !R.cases[c.name] || !R.cases[c.name].forces) return; const ty = (c.loads || []).map(l => pt[l.pat]);
      if (ty.length && ty.every(t => t === 'Dead' || t === 'SuperDead')) fac.push([c.name, 1.2]); else if (ty.length && ty.every(t => /Live/.test(t || ''))) fac.push([c.name, 1.0]); });
    return fac;
  };
  const gravV = (R, fac, tag, n) => { let v = null; fac.forEach(([k, f]) => { const F = (R.cases[k].forces.max || {})[tag]; if (!F) return; const V = comp(F, 1, n); v = v ? v.map((x, i) => x + f * V[i]) : V.map(x => f * x); }); return v; };
  // RC detailing rules of the seismic system chosen in Define › Seismic Design Data: 'SMF' (default, also walls / dual), 'IMF', 'OMF'
  DS.rcSys = (m) => { const s = ((m || M()).settings || {}).seismic, sy = s && OS.ComboGen ? OS.ComboGen.system(s.system) : null; return (sy && sy[7] && sy[7].rc) || 'SMF'; };
  DS.steelSys = (m) => { const s = ((m || M()).settings || {}).seismic, sy = s && OS.ComboGen ? OS.ComboGen.system(s.system) : null; return (sy && sy[7] && sy[7].steel) || 'SMF'; };
  DS.comp = comp; DS.gravV = (R, fac, tag, n) => gravV(R, fac, tag, n); DS.byObject = (R) => byObject(R);
  const byObject = (R) => { const g = new Map(); (R.model.frames || []).forEach(f => { if (!g.has(f.fid)) g.set(f.fid, []); g.get(f.fid).push(f); }); return g; };

  // ---------- concrete helpers (N, mm) ----------
  DS.asReq = (Mu, b, d, fc, fy) => { const Mn = Math.abs(Mu) * 1e6 / 0.9; if (Mn <= 0) return 0; const k = fy / (2 * 0.85 * fc * b), disc = d * d - 4 * k * Mn / fy; return disc < 0 ? Infinity : (d - Math.sqrt(disc)) / (2 * k); };
  DS.mn = (As, b, d, fc, fy) => { const a = As * fy / (0.85 * fc * b); return As * fy * (d - a / 2) / 1e6; };   // kNm
  DS.beta1 = fc => fc <= 28 ? 0.85 : Math.max(0.65, 0.85 - 0.05 * (fc - 28) / 7);
  // member length and depths of the members framing in (model objects)
  DS.memberInfo = (fid) => {
    const m = M(), f = m.frames.find(x => x.id === fid); if (!f) return {};
    const N = id => OS.nodeById(m, id), a = N(f.i), b = N(f.j), L = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) * 1000;
    const at = (id, kind) => m.frames.filter(o => o !== f && o.kind === kind && (o.i === id || o.j === id)).map(o => m.frameSections.find(s => s.name === o.sec)).filter(Boolean);
    const depth = (secs) => Math.max(0, ...secs.map(s => +(s.h || s.D || s.d) || 0));
    return { L, hcI: depth(at(f.i, 'Column')), hcJ: depth(at(f.j, 'Column')), hbI: depth(at(f.i, 'Beam')), hbJ: depth(at(f.j, 'Beam')) };
  };

  // ======================= CONCRETE BEAMS =======================
  DS.beamCheck = (s, fc, fy, env, info) => {   // pure calculation (also used by the hand-calculation test)
    const fyt = fy, b = +s.b, hh = +s.h, cov = +s.cover || 40, db = +s.dia || 19, dt = +s.tie || 10;
    const bars = OS.rebarBars ? OS.rebarBars(s) : [], ymax = Math.max(...bars.map(q => q[0]), 0), ymin = Math.min(...bars.map(q => q[0]), 0);
    // bars of each face: the outer layer and a second layer within db + max(25, db) of it; d from the centroid of the face bars
    const tol = db + Math.max(25, db) + 1, top = bars.filter(q => q[0] >= ymax - tol && q[0] > 0), bot = bars.filter(q => q[0] <= ymin + tol && q[0] < 0);
    const cen = (g) => g.reduce((a, q) => a + q[0] * q[2], 0) / Math.max(1e-9, g.reduce((a, q) => a + q[2], 0));
    const d1 = hh - cov - dt - db / 2, d = top.length && bot.length ? Math.min(d1, hh / 2 + cen(top), hh / 2 - cen(bot)) : d1;
    const AsT = top.reduce((a, q) => a + q[2], 0) || (+s.nbB || 2) * Math.PI * db * db / 4;
    const AsB = bot.reduce((a, q) => a + q[2], 0) || AsT;
    const o = { d, AsT, AsB };
    o.asMin = Math.max(0.25 * Math.sqrt(fc) / fy, 1.4 / fy) * b * d;
    const rq = (Mu) => { const a = DS.asReq(Mu, b, d, fc, fy); return Mu ? Math.max(a, Math.min(o.asMin, 4 / 3 * a)) : 0; };
    o.reqB = rq(env.Mpos); o.reqT = rq(env.Mneg);
    o.phiMnB = 0.9 * DS.mn(AsB, b, d, fc, fy); o.phiMnT = 0.9 * DS.mn(AsT, b, d, fc, fy);
    const cT = AsT * fy / (0.85 * fc * b) / DS.beta1(fc); o.epsT = 0.003 * (d - cT) / cT;
    o.rhoMax = Math.max(AsT, AsB) / (b * d);
    // system (info.sys): SMF §18.6 (Mpr at 1.25fy, Vc = 0 rule), IMF §18.4.2.3(a) (Mn at fy, Vc counted), OMF §18.3 (analysis shear only)
    const sys = o.sys = info.sys || 'SMF';
    o.ln = Math.max(0.5 * info.L, info.L - 0.5 * (info.hcI + info.hcJ));
    o.Mpr = sys === 'SMF' ? DS.mn(AsT, b, d, fc, 1.25 * fy) + DS.mn(AsB, b, d, fc, 1.25 * fy) : sys === 'IMF' ? DS.mn(AsT, b, d, fc, fy) + DS.mn(AsB, b, d, fc, fy) : 0;
    o.Vsw = o.Mpr * 1e3 / o.ln; o.Ve = sys === 'OMF' ? env.Vu : Math.max(o.Vsw + env.Vg, env.Vu);
    o.Vc = 0.17 * Math.sqrt(fc) * b * d / 1e3; o.VcE = sys === 'SMF' && o.Vsw >= 0.5 * o.Ve ? 0 : o.Vc;
    const legs = +s.legsX || 2, Av = legs * Math.PI * dt * dt / 4, sp = +s.sTie || 150; o.avsProv = Av / sp; o.sp = sp;
    const Vsmax = 0.66 * Math.sqrt(fc) * b * d / 1e3, Vs = Math.min(o.avsProv * fyt * d / 1e3, Vsmax);
    o.avsReq = Math.max(0, (env.Vu / 0.75 - o.Vc) * 1e3 / (fyt * d)); o.avsReqE = Math.max(0, (o.Ve / 0.75 - o.VcE) * 1e3 / (fyt * d));
    o.avsMin = Math.max(0.062 * Math.sqrt(fc), 0.35) * b / fyt;
    o.sMaxH = sys === 'SMF' ? Math.min(d / 4, 6 * db, 150) : sys === 'IMF' ? Math.min(d / 4, 8 * db, 24 * dt, 300) : Math.min(d / 2, 600);   // §18.6.4.4 / §18.4.2.4 / §9.7.6.2.2
    o.phiVn = 0.75 * (o.Vc + Vs); o.phiVnE = 0.75 * (o.VcE + Vs);
    const Acp = b * hh, pcp = 2 * (b + hh); o.Tth = 0.083 * Math.sqrt(fc) * Acp * Acp / pcp / 1e6;
    const x1 = b - 2 * (cov + dt / 2), y1 = hh - 2 * (cov + dt / 2), Aoh = x1 * y1, ph = 2 * (x1 + y1), Ao = 0.85 * Aoh;
    o.atsReq = env.Tu > 0.75 * o.Tth ? env.Tu * 1e6 / (0.75 * 2 * Ao * fyt) : 0; o.alReq = o.atsReq * ph;
    o.torsionLim = Math.sqrt((env.Vu * 1e3 / (b * d)) ** 2 + (env.Tu * 1e6 * ph / (1.7 * Aoh * Aoh)) ** 2) / (0.75 * (o.Vc * 1e3 / (b * d) + 0.66 * Math.sqrt(fc)));
    o.transReq = Math.max(o.avsReq, o.avsReqE) + 2 * o.atsReq;
    o.ratios = { 'flexure M+': Math.abs(env.Mpos) / o.phiMnB, 'flexure M−': Math.abs(env.Mneg) / o.phiMnT, 'shear Vu': env.Vu / o.phiVn, 'shear Ve (capacity)': o.Ve / o.phiVnE, 'stirrups Av/s+2At/s': o.transReq / o.avsProv, 'torsion section': o.torsionLim };
    o.gov = Object.entries(o.ratios).filter(([, v]) => isFinite(v)).sort((a, c) => c[1] - a[1])[0] || ['', 0];
    const fl = [];
    if (!isFinite(o.reqB) || !isFinite(o.reqT)) fl.push('SECTION TOO SMALL for flexure');
    if (sys === 'SMF' && o.rhoMax > 0.025) fl.push('ρ > 0.025 (§18.6.3.1)');
    if (sys === 'SMF' && o.phiMnB < 0.5 * o.phiMnT) fl.push('M+ capacity < ½ M− (§18.6.3.2)');
    if (sys === 'IMF' && o.phiMnB < o.phiMnT / 3) fl.push('M+ capacity < ⅓ M− (§18.4.2.2)');
    if (o.epsT < 0.005) fl.push('εt < 0.005 (not tension-controlled)');
    if (sp > o.sMaxH) fl.push(sys === 'OMF' ? `stirrup s ${sp} > ${Math.floor(o.sMaxH)} mm (§9.7.6.2.2)` : `hoop s ${sp} > ${Math.floor(o.sMaxH)} mm in 2h (${sys === 'SMF' ? '§18.6.4.4' : '§18.4.2.4'})`);
    if (o.avsProv < o.avsMin && env.Vu > 0.5 * 0.75 * o.Vc) fl.push('Av/s < Av,min');
    if (o.torsionLim > 1) fl.push('TORSION: section too small (§22.7.7.1)');
    o.flags = fl; o.ok = o.gov[1] <= 1 && !fl.some(x => /TOO SMALL|TORSION/.test(x));
    return o;
  };
  // envelope of a beam member (all its analysis elements and stations): M3 max / min, |V2|, |T|, gravity shear Vg (1.2D + 1.0L)
  DS.beamDemand = (R, els, fid, sets, n, gfac) => {
    let mp = { v: 0 }, mn = { v: 0 }, vu = { v: 0 }, tu = { v: 0 };
    sets.forEach(ls => els.forEach(e => { const F = ls.F[e.tag]; if (!F) return;
      comp(F, 5, n).forEach(v => { if (v > mp.v) mp = { v, k: ls.key }; if (v < mn.v) mn = { v, k: ls.key }; });
      comp(F, 1, n).forEach(v => { if (Math.abs(v) > vu.v) vu = { v: Math.abs(v), k: ls.key }; });
      comp(F, 3, n).forEach(v => { if (Math.abs(v) > tu.v) tu = { v: Math.abs(v), k: ls.key }; }); }));
    let Vg = 0; els.forEach(e => { const v = gravV(R, gfac, e.tag, n); if (v) Vg = Math.max(Vg, ...v.map(Math.abs)); });
    const Lel = els.reduce((a, e) => a + (+e.L || 0), 0) * 1000, mi = DS.memberInfo(fid);   // length from the analysis elements if the model object is not found
    return { mp, mn, vu, tu, Vg, info: { L: mi.L || Lel, hcI: mi.hcI || 0, hcJ: mi.hcJ || 0 } };
  };
  DS.concreteBeams = (R) => {
    const m = M(), { sets, src } = DS.loadSets(R), n = R.nst || 3, rows = [], gfac = DS.gravitySets(R);
    byObject(R).forEach((els, fid) => {
      const f0 = els[0], s = m.frameSections.find(x => x.name === f0.sec); if (!s || s.shape !== 'RectRC' || f0.kind !== 'Beam') return;
      const fc = +matOf(m, s.mat).fc || 30, fy = +matOf(m, s.rebarMat).fy || 420;
      const { mp, mn, vu, tu, Vg, info } = DS.beamDemand(R, els, fid, sets, n, gfac); info.sys = DS.rcSys(m);
      const o = DS.beamCheck(s, fc, fy, { Mpos: mp.v, Mneg: mn.v, Vu: vu.v, Tu: tu.v, Vg }, info);
      rows.push([fid, s.name, fix(mp.v), mp.k || '', fix(mn.v), mn.k || '', Math.round(o.reqB), Math.round(o.reqT), Math.round(o.AsB), Math.round(o.AsT), fix(o.phiMnB, 1), fix(o.phiMnT, 1),
        fix(vu.v), fix(Vg), fix(o.Mpr, 1), fix(o.ln / 1000, 3), fix(o.Ve), o.VcE === 0 ? 'Vc = 0' : 'Vc', fix(Math.max(o.avsReq, o.avsReqE), 3), fix(o.avsProv, 3), Math.floor(o.sMaxH),
        fix(tu.v), fix(0.75 * o.Tth), fix(o.atsReq, 4), Math.round(o.alReq), fix(o.gov[1], 3), o.gov[0], o.flags.join('; '), o.ok ? 'OK' : 'NOT OK']);
    });
    return { head: ['Beam', 'Section', 'M3 max (+) (kNm)', 'combo', 'M3 min (−) (kNm)', 'combo', 'As req bottom (mm²)', 'As req top (mm²)', 'As prov. bottom (mm²)', 'As prov. top (mm²)', 'φMn+ (kNm)', 'φMn− (kNm)',
      'Vu (kN)', 'Vg 1.2D+1.0L (kN)', 'ΣMpr (kNm)', 'ln (m)', 'Ve (kN)', 'Vc in hinge zone', 'Av/s req (mm²/mm)', 'Av/s prov.', 's max hinge zone (mm)', 'Tu (kNm)', 'φTth (kNm)', 'At/s req (mm²/mm)', 'Al req (mm²)', 'D/C ratio', 'governing', 'remarks', 'Check'], rows,
      note: `ACI 318-19 (identical to SNI 2847:2019). Rules of the ${({ SMF: 'special', IMF: 'intermediate', OMF: 'ordinary' })[DS.rcSys(m)]} moment frame (Define › Seismic Design Data; default special). ${DS.rcSys(m) === 'IMF' ? 'IMF §18.4.2: Ve from Mn at fy (not Mpr), Vc counted, M+ ≥ ⅓M−, hoops s ≤ min(d/4, 8db, 24dt, 300) in 2h. ' : DS.rcSys(m) === 'OMF' ? 'OMF §18.3: analysis shear only, stirrups s ≤ min(d/2, 600). ' : ''}The clauses below are those of the special moment frame beams. Flexure §9.5 / §22.2 (φ 0.9, singly reinforced per face), As,min §9.6.1 (or 4/3 As req); shear §22.5 (Vc = 0.17√f′c·bw·d, Vs ≤ 0.66√f′c·bw·d, φ 0.75); ` +
        `capacity design §18.6.5: Ve = (Mpr⁺ + Mpr⁻)/ln + Vg with Mpr at 1.25 fy, φ = 1, ln = length − ½(column depths at both ends), Vg from 1.2D + 1.0L of the linear dead / live cases; Vc = 0 when (Mpr⁺+Mpr⁻)/ln ≥ ½Ve; hoops in 2h: s ≤ min(d/4, 6db, 150). ` +
        `Torsion §22.7: Tth = 0.083√f′c·Acp²/pcp, At/s = Tu/(φ·2Ao·fyt) (θ 45°, Ao = 0.85Aoh), Al = At/s·ph, section limit §22.7.7.1; stirrups Av/s + 2At/s. Forces from the ${src === 'combos' ? 'chosen load combinations' : 'linear load cases (no combinations defined)'}. ` +
        'Assumptions: outer layer bars = As per face; M3 + = bottom in tension (element local axes); compression steel and slab flange ignored (they raise Mpr — check Ve with the real top steel incl. slab bars).' };
  };

  // ACI 318-19 nominal P–M by strain compatibility (§22.2): εcu = 0.003, rectangular block 0.85f′c over β1·c (§22.2.2.4),
  // elastic–perfectly plastic bars (fy, Es = 200 000 MPa), displaced concrete subtracted; φ from εt (Table 21.2.2).
  // axis 'z' → M3 (depth along local 2 = h), 'y' → M2 (depth along local 3 = b). Pu: compression + (kN). Returns {Mn kNm, phi, et, c}
  DS.aciPM = (s, fc, fy, axis, Pu) => {
    const circ = s.shape === 'CircRC', H = circ ? +s.D : (axis === 'y' ? +s.b : +s.h), W = circ ? +s.D : (axis === 'y' ? +s.h : +s.b);
    const bars = (OS.rebarBars ? OS.rebarBars(s) : []).map(q => ({ y: axis === 'y' ? -q[1] : q[0], A: q[2] }));   // y from the centroid towards the compression face
    const b1 = DS.beta1(fc), Es = 200000, ey = fy / Es, NS = 200;
    const width = (y) => circ ? 2 * Math.sqrt(Math.max(0, (H / 2) ** 2 - y * y)) : W;   // y measured from the centroid
    const sect = (c) => {   // N, N·mm for a neutral-axis depth c from the compression face (y = +H/2)
      const a = Math.min(b1 * c, H); let C = 0, Mc = 0;
      for (let k = 0; k < NS; k++) { const y0 = H / 2 - (k + 0.5) * a / NS, dA = width(y0) * a / NS; C += 0.85 * fc * dA; Mc += 0.85 * fc * dA * y0; }
      let F = C, Mm = Mc;
      bars.forEach(br => { const dist = H / 2 - br.y, e = 0.003 * (c - dist) / c, fs = Math.max(-fy, Math.min(fy, Es * e)), disp = dist <= a ? 0.85 * fc : 0; F += br.A * (fs - disp); Mm += br.A * (fs - disp) * br.y; });
      return { F, Mm };
    };
    const P = Pu * 1e3; let lo = 1e-3 * H, hi = 50 * H;
    if (sect(hi).F < P) return { Mn: 0, phi: 0.65, et: 0, c: Infinity, over: true };
    if (sect(lo).F > P) lo = 1e-6 * H;
    for (let it = 0; it < 80; it++) { const mid = 0.5 * (lo + hi); if (sect(mid).F > P) hi = mid; else lo = mid; }
    const c = 0.5 * (lo + hi), r = sect(c), dt = Math.max(...bars.map(br => H / 2 - br.y));
    const et = 0.003 * (dt - c) / c, phi = et <= ey ? 0.65 : et >= ey + 0.003 ? 0.9 : 0.65 + 0.25 * (et - ey) / 0.003;
    return { Mn: Math.abs(r.Mm) / 1e6, phi, et, c };
  };
  // ======================= CONCRETE COLUMNS =======================
  // demand points of a column: every station of every load set, magnified (nonsway §6.6.4.5) when P-Δ is off.
  // They do not depend on the reinforcement ((EI)eff = 0.4EcIg/(1 + βdns) uses the gross section), so a design can reuse them.
  DS.columnDemand = (m, s, els, sets, n, fid, pdelta) => {
    const fc = +matOf(m, s.mat).fc || 30, Ec = 4700 * Math.sqrt(fc);
    const p = OS.secProps(s), Ag = p.A * 1e6, Ig3 = p.I3 * 1e12, Ig2 = p.I2 * 1e12;
    // slenderness §6.2.5 / §6.6.4 (only when the analysis has no P-Δ): k = 1, lu = length − depth of the beams at the top, r = √(I/A)
    const mi = DS.memberInfo(fid), Lm = mi.L || els.reduce((a, e) => a + (+e.L || 0), 0) * 1000, lu = Math.max(0.5 * Lm, Lm - Math.max(mi.hbJ || 0, mi.hbI || 0));
    const r3 = Math.sqrt(Ig3 / Ag), r2 = Math.sqrt(Ig2 / Ag), sl3 = lu / r3, sl2 = lu / r2;
    const EI3 = 0.4 * Ec * Ig3 / 1.6, EI2 = 0.4 * Ec * Ig2 / 1.6, Pc3 = Math.PI ** 2 * EI3 / lu ** 2 / 1e3, Pc2 = Math.PI ** 2 * EI2 / lu ** 2 / 1e3;  // kN, βdns = 0.6
    const hmm = s.shape === 'CircRC' ? +s.D : +s.h, bmm = s.shape === 'CircRC' ? +s.D : +s.b;
    // Cm (§6.6.4.5.3): M1/M2 positive in double curvature (end moments of opposite sign along the member)
    const cmOf = (a, b_) => { const M2_ = Math.max(Math.abs(a), Math.abs(b_)); if (M2_ < 1e-9) return 1; const r = Math.min(Math.abs(a), Math.abs(b_)) / M2_ * (a * b_ < 0 ? 1 : -1); return 0.6 - 0.4 * r; };
    const pts = [];
    sets.forEach(ls => els.forEach(e => { const F = ls.F[e.tag]; if (!F) return; const N = comp(F, 0, n), M2 = comp(F, 4, n), M3 = comp(F, 5, n);
      const cm3 = cmOf(M3[0], M3[n - 1]), cm2 = cmOf(M2[0], M2[n - 1]);
      for (let i = 0; i < n; i++) {
        const Pu = Math.max(0, -N[i]); let mu3 = Math.abs(M3[i]), mu2 = Math.abs(M2[i]), d3 = 1, d2 = 1;
        if (!pdelta) {
          if (sl3 > 22) { d3 = Pu >= 0.75 * Pc3 ? Infinity : Math.max(1, cm3 / (1 - Pu / (0.75 * Pc3))); mu3 = d3 * Math.max(mu3, Pu * (15 + 0.03 * hmm) / 1e3); }
          if (sl2 > 22) { d2 = Pu >= 0.75 * Pc2 ? Infinity : Math.max(1, cm2 / (1 - Pu / (0.75 * Pc2))); mu2 = d2 * Math.max(mu2, Pu * (15 + 0.03 * bmm) / 1e3); }
        }
        pts.push({ Pu, M2: mu2, M3: mu3, d2, d3, k: ls.key, N: N[i] });
      } }));
    let vmax = 0; sets.forEach(ls => els.forEach(e => { const F = ls.F[e.tag]; if (!F) return; comp(F, 1, n).concat(comp(F, 2, n)).forEach(v => { vmax = Math.max(vmax, Math.abs(v)); }); }));
    return { pts, vmax, lu, sl3, sl2, hmm, bmm, Ag, pdelta };
  };
  // P–M–M (sum of the uniaxial ratios, conservative), shear and detailing of one RC column for the demand D
  DS.columnCheck = (s, fc, fy, D) => {
    const Ag = D.Ag, hmm = D.hmm, bmm = D.bmm, lu = D.lu;
    const Ast = (OS.rebarBars ? OS.rebarBars(s) : []).reduce((a, q) => a + q[2], 0), rho = Ast / Ag;
    const P0 = (0.85 * fc * (Ag - Ast) + fy * Ast) / 1e3, phiPmax = 0.65 * 0.8 * P0;   // §22.4.2 (tied)
    let g = { r: -1 };
    D.pts.forEach(q => {
      const a3 = DS.aciPM(s, fc, fy, 'z', q.Pu), a2 = DS.aciPM(s, fc, fy, 'y', q.Pu), ph = Math.min(a3.phi, a2.phi), m3 = a3.Mn * a3.phi, m2 = a2.Mn * a2.phi;
      const rP = q.Pu / phiPmax, rM = (m3 > 0 ? q.M3 / m3 : Infinity) + (m2 > 0 ? q.M2 / m2 : Infinity), r = Math.max(rP, rM);
      if (r > g.r) g = Object.assign({}, q, { r, m2, m3, ph });
    });
    // capacity design shear §18.7.6: Ve = 2·Mpr/lu, Mpr ≈ 1.25·Mn(Pu) (φ = 1), ≥ analysis shear; Vc = 0 if Pu < Ag·f′c/20
    // system (D.sys): SMF §18.7.6 (Mpr at 1.25fy, Vc = 0 rule), IMF §18.4.3.1(a) (Mn at fy), OMF §18.3.3 / §22.5 (analysis shear)
    const sys = D.sys || 'SMF';
    const MprC = sys === 'OMF' ? 0 : DS.aciPM(s, fc, (sys === 'SMF' ? 1.25 : 1) * fy, 'z', g.Pu || 0).Mn, Ve = Math.max(2 * MprC * 1e3 / lu, D.vmax);   // Mpr (1.25 fy) / Mn (fy) at the governing axial load
    const Vc0 = 0.17 * (1 + (g.Pu || 0) * 1e3 / (14 * Ag)) * Math.sqrt(fc) * bmm * (hmm - (+s.cover || 40) - (+s.tie || 10) - (+s.dia || 19) / 2) / 1e3;
    const dcol = hmm - (+s.cover || 40) - (+s.tie || 10) - (+s.dia || 19) / 2, Vc = sys === 'SMF' && (g.Pu || 0) * 1e3 < Ag * fc / 20 ? 0 : Vc0;
    const legs = +(s.legsX || s.legsY) || 2, Av = legs * Math.PI * (+s.tie || 10) ** 2 / 4, sp = +s.sTie || 100;   // shear along h (Ve from M3): legs parallel to h = legsX
    const phiVn = 0.75 * (Vc + Math.min(Av * fy * dcol / sp / 1e3, 0.66 * Math.sqrt(fc) * bmm * dcol / 1e3));
    const db_ = +s.dia || 19, dt_ = +s.tie || 10, cmin = Math.min(bmm, hmm);
    const sMax = sys === 'SMF' ? Math.min(cmin / 4, 6 * db_, 150) : sys === 'IMF' ? Math.min(8 * db_, 24 * dt_, cmin / 2, 300) : Math.min(16 * db_, 48 * dt_, cmin);   // §18.7.5.3 / §18.4.3.3 / §25.7.2.1
    const fl = [];
    if (rho < 0.01) fl.push('ρ < 1 %'); if (sys === 'SMF' && rho > 0.06) fl.push('ρ > 6 % (§18.7.4.1)'); if (sys !== 'SMF' && rho > 0.08) fl.push('ρ > 8 % (§10.6.1.1)');
    if (sp > sMax) fl.push(sys === 'OMF' ? `tie s ${sp} > ${Math.floor(sMax)} mm (§25.7.2.1)` : `hoop s ${sp} > ${Math.floor(sMax)} mm in lo (${sys === 'SMF' ? '§18.7.5.3' : '§18.4.3.3'})`);
    if (sys === 'SMF' && cmin < 300) fl.push('least dimension < 300 mm (§18.7.2.1)');
    if (!D.pdelta && (D.sl3 > 100 || D.sl2 > 100)) fl.push('klu/r > 100');
    if (g.d3 === Infinity || g.d2 === Infinity) fl.push('BUCKLING: Pu ≥ 0.75 Pc');
    const rv = Ve / phiVn, rMax = Math.max(g.r, rv);
    return { g, rho, Ast, phiPmax, MprC, Ve, Vc, phiVn, dcol, sMax, fl, rv, rMax, ok: rMax <= 1 && !fl.some(x => /BUCKLING|ρ </.test(x)) };
  };
  DS.concreteColumns = (R) => {
    const m = M(), { sets, src } = DS.loadSets(R), n = R.nst || 3, rows = [], pdelta = !!(m.settings || {}).pdelta;
    byObject(R).forEach((els, fid) => {
      const f0 = els[0], s = m.frameSections.find(x => x.name === f0.sec); if (!s || !/RectRC|CircRC/.test(s.shape) || f0.kind !== 'Column') return;
      const fc = +matOf(m, s.mat).fc || 30, fy = +matOf(m, s.rebarMat).fy || 420;
      const D = DS.columnDemand(m, s, els, sets, n, fid, pdelta); D.sys = DS.rcSys(m); const c = DS.columnCheck(s, fc, fy, D), g = c.g;
      rows.push([fid, s.name, g.k || '', fix(g.Pu, 1), fix(g.M2), fix(g.M3), fix(g.m2, 1), fix(g.m3, 1), fix(g.ph, 3), fix(c.phiPmax, 0), pdelta ? 'P-Δ in analysis' : `${fix(D.sl3, 1)} / ${fix(D.sl2, 1)}`, pdelta ? '' : `${fix(g.d3, 3)} / ${fix(g.d2, 3)}`,
        fix(c.rho * 100), fix(D.vmax, 1), fix(c.MprC, 1), fix(c.Ve, 1), c.Vc === 0 ? 'Vc = 0' : fix(c.Vc, 1), fix(c.phiVn, 1), Math.floor(c.sMax), fix(g.r, 3), fix(c.rv, 3), fix(c.rMax, 3), c.fl.join('; '), c.ok ? 'OK' : 'NOT OK']);
    });
    return { head: ['Column', 'Section', 'Governing combo', 'Pu (kN, + comp.)', 'Mu2 (kNm)', 'Mu3 (kNm)', 'φMn2 at Pu (kNm)', 'φMn3 at Pu (kNm)', 'φ', 'φPn,max (kN)', 'klu/r (3 / 2)', 'δns (3 / 2)', 'ρ (%)', 'Vu max (kN)', 'Mpr (kNm)', 'Ve (kN)', 'Vc (kN)', 'φVn (kN)', 's max lo (mm)', 'P–M–M ratio', 'shear ratio', 'D/C ratio', 'remarks', 'Check'], rows,
      note: `ACI 318-19 (identical to SNI 2847:2019). Rules of the ${({ SMF: 'special', IMF: 'intermediate', OMF: 'ordinary' })[DS.rcSys(m)]} moment frame. ${DS.rcSys(m) === 'IMF' ? 'IMF §18.4.3: Ve = 2Mn/lu at fy, Vc counted, hoops so ≤ min(8db, 24dt, c/2, 300), ρ ≤ 8 %. ' : DS.rcSys(m) === 'OMF' ? 'OMF: analysis shear (§18.3.3 asks the IMF shear rule for columns with lu ≤ 5c1 — check yourself), ties s ≤ min(16db, 48dt, least dimension), ρ ≤ 8 %. ' : ''}The clauses below are those of the special moment frame columns. Mn(Pu) by strain compatibility §22.2 (εcu = 0.003, 0.85f′c block over β1c, elastic–perfectly plastic bars, displaced concrete subtracted); φ from the net tensile strain εt, Table 21.2.2 (0.65 → 0.90); φPn,max = 0.65·0.80·[0.85f′c(Ag − Ast) + fy·Ast] (§22.4.2); biaxial Mu2/φMn2 + Mu3/φMn3 ≤ 1 (conservative linear). ` +
        (pdelta ? 'Second-order effects: P-Δ is in the analysis (geomTransf PDelta on columns), no magnification applied. ' : 'No P-Δ in the analysis: nonsway magnification §6.6.4.5 (k = 1, lu = length − beam depth, (EI)eff = 0.4EcIg/(1+0.6), Cm from the end moments, Mmin = Pu(15+0.03h)); for sway frames turn on P-Δ (Analysis Options). ') +
        `Shear §18.7.6: Ve = 2Mpr/lu, Mpr = Mn(Pu) with 1.25 fy (φ = 1), ≥ analysis shear; Vc = 0 if Pu < Ag·f′c/20, else 0.17(1 + Nu/14Ag)√f′c·b·d. Hoops in lo: s ≤ min(b/4, 6db, 150). ρ 1–6 % (§18.7.4.1). Forces from the ${src === 'combos' ? 'chosen load combinations' : 'linear load cases'}. Strong column–weak beam: separate table.` };
  };

  // ======================= STEEL =======================
  DS.steelGeo = (s) => {   // mm
    if (s.shape === 'ISteel') { const d = +s.d, bf = +s.bf, tf = +s.tf, tw = +s.tw, hw = d - 2 * tf, A = 2 * bf * tf + hw * tw;
      const Ix = (bf * d ** 3 - (bf - tw) * hw ** 3) / 12, Iy = 2 * tf * bf ** 3 / 12 + hw * tw ** 3 / 12, Zx = bf * tf * (d - tf) + tw * hw * hw / 4, Zy = tf * bf * bf / 2 + hw * tw * tw / 4;
      const J = (2 * bf * tf ** 3 + hw * tw ** 3) / 3, ho = d - tf, Cw = Iy * ho * ho / 4, Sx = 2 * Ix / d, Sy = 2 * Iy / bf;
      return { type: 'I', d, bf, tf, tw, hw, A, Ix, Iy, Zx, Zy, Sx, Sy, J, ho, Cw, rx: Math.sqrt(Ix / A), ry: Math.sqrt(Iy / A), rts: Math.sqrt(Math.sqrt(Iy * Cw) / Sx), Aw: d * tw, lamF: bf / (2 * tf), lamW: hw / tw }; }
    if (s.shape === 'Box') { const d = +s.d, b = +s.b, t = +s.t, A = b * d - (b - 2 * t) * (d - 2 * t), Ix = (b * d ** 3 - (b - 2 * t) * (d - 2 * t) ** 3) / 12, Iy = (d * b ** 3 - (d - 2 * t) * (b - 2 * t) ** 3) / 12;
      return { type: 'Box', d, b, t, A, Ix, Iy, Zx: b * d * d / 4 - (b - 2 * t) * (d - 2 * t) ** 2 / 4, Zy: d * b * b / 4 - (d - 2 * t) * (b - 2 * t) ** 2 / 4, Sx: 2 * Ix / d, Sy: 2 * Iy / b, rx: Math.sqrt(Ix / A), ry: Math.sqrt(Iy / A), Aw: 2 * (d - 3 * t) * t, lamF: (b - 3 * t) / t, lamW: (d - 3 * t) / t }; }
    if (s.shape === 'Pipe') { const D = +s.D, t = +s.t, Di = D - 2 * t, A = Math.PI / 4 * (D * D - Di * Di), I = Math.PI / 64 * (D ** 4 - Di ** 4);
      return { type: 'Pipe', D, t, A, Ix: I, Iy: I, Zx: (D ** 3 - Di ** 3) / 6, Zy: (D ** 3 - Di ** 3) / 6, Sx: 2 * I / D, Sy: 2 * I / D, rx: Math.sqrt(I / A), ry: Math.sqrt(I / A), Aw: A / 2, lamF: D / t, lamW: D / t }; }
    return null;
  };
  // AISC 360-16 member strengths (N, mm → kN, kNm)
  DS.steelStrength = (g, Fy, E, L, Lb) => {   // L: member length for compression (K = 1); Lb: unbraced length for LTB (default L)
    if (Lb == null) Lb = L;
    const rt = Math.sqrt(E / Fy), cls = {};
    let Q = 1;   // E7: Qs (unstiffened, AISC 360-10 E7.1) × Qa (stiffened, effective width)
    if (g.type === 'I') { const lf = g.lamF, lw = g.lamW;
      cls.compF = lf <= 0.56 * rt ? 'nonslender' : 'slender'; cls.compW = lw <= 1.49 * rt ? 'nonslender' : 'slender';
      const Qs = lf <= 0.56 * rt ? 1 : lf <= 1.03 * rt ? 1.415 - 0.74 * lf / rt : 0.69 * E / (Fy * lf * lf);
      let Qa = 1; if (lw > 1.49 * rt) { const be = Math.min(g.hw, 1.92 * g.tw * rt * (1 - 0.34 / lw * rt)); Qa = (g.A - (g.hw - be) * g.tw) / g.A; }
      Q = Qs * Qa; }
    else if (g.type === 'Box') { const lam = Math.max(g.lamF, g.lamW); cls.compF = lam <= 1.40 * rt ? 'nonslender' : 'slender';
      if (lam > 1.40 * rt) { const be = l => Math.min(l * g.t, 1.92 * g.t * rt * (1 - 0.38 / l * rt)); Q = (g.A - 2 * (g.lamF * g.t - be(g.lamF)) * g.t - 2 * (g.lamW * g.t - be(g.lamW)) * g.t) / g.A; } }
    else if (g.type === 'Pipe') { const lam = g.lamF; cls.compF = lam <= 0.11 * E / Fy ? 'nonslender' : 'slender'; if (lam > 0.11 * E / Fy) Q = Math.min(1, 0.038 * E / (Fy * lam) + 2 / 3); }
    const sl = L / Math.min(g.rx, g.ry), Fe = Math.PI ** 2 * E / (sl * sl), QF = Q * Fy;
    const Fcr = QF / Fe <= 2.25 ? Math.pow(0.658, QF / Fe) * QF : 0.877 * Fe;
    let Mnx = Fy * g.Zx, Mny;
    if (g.type === 'I') {
      const lpf = 0.38 * rt, lrf = 1.0 * rt, lpw = 3.76 * rt, lrw = 5.70 * rt;
      cls.flexF = g.lamF <= lpf ? 'compact' : g.lamF <= lrf ? 'noncompact' : 'slender'; cls.flexW = g.lamW <= lpw ? 'compact' : g.lamW <= lrw ? 'noncompact' : 'slender';
      const Mp = Fy * g.Zx, c = 1, Lp = 1.76 * g.ry * rt, Lr = 1.95 * g.rts * (E / (0.7 * Fy)) * Math.sqrt(g.J * c / (g.Sx * g.ho) + Math.sqrt((g.J * c / (g.Sx * g.ho)) ** 2 + 6.76 * (0.7 * Fy / E) ** 2));
      let Mltb = Mp; if (Lb > Lp && Lb <= Lr) Mltb = Mp - (Mp - 0.7 * Fy * g.Sx) * (Lb - Lp) / (Lr - Lp); else if (Lb > Lr) { const Fcr2 = Math.PI ** 2 * E / (Lb / g.rts) ** 2 * Math.sqrt(1 + 0.078 * g.J * c / (g.Sx * g.ho) * (Lb / g.rts) ** 2); Mltb = Fcr2 * g.Sx; }
      let Mflb = Mp;
      if (cls.flexF === 'noncompact') Mflb = Mp - (Mp - 0.7 * Fy * g.Sx) * (g.lamF - lpf) / (lrf - lpf);
      else if (cls.flexF === 'slender') { const kc = Math.min(0.76, Math.max(0.35, 4 / Math.sqrt(g.lamW))); Mflb = 0.9 * E * kc * g.Sx / (g.lamF * g.lamF); }
      Mnx = Math.min(Mp, Mltb, Mflb);
      if (cls.flexW !== 'compact') Mnx = Math.min(Mnx, Fy * g.Sx);
      const Mpy = Math.min(Fy * g.Zy, 1.6 * Fy * g.Sy); Mny = cls.flexF === 'compact' ? Mpy : cls.flexF === 'noncompact' ? Mpy - (Mpy - 0.7 * Fy * g.Sy) * (g.lamF - lpf) / (lrf - lpf) : 0.69 * E / (g.lamF ** 2) * g.Sy;
      cls.Lp = Lp; cls.Lr = Lr; cls.Mltb = Mltb; cls.Mp = Mp;
    } else if (g.type === 'Box') {
      const lp = 1.12 * rt, lr = 1.40 * rt; cls.flexF = g.lamF <= lp ? 'compact' : g.lamF <= lr ? 'noncompact' : 'slender';
      const red = (Mp, S) => cls.flexF === 'compact' ? Mp : cls.flexF === 'noncompact' ? Math.min(Mp, Mp - (Mp - Fy * S) * (3.57 * g.lamF / rt - 4)) : Fy * S * 0.9;
      Mnx = red(Fy * g.Zx, g.Sx); Mny = red(Fy * g.Zy, g.Sy);
    } else {
      const lam = g.lamF, lp = 0.07 * E / Fy, lr = 0.31 * E / Fy; cls.flexF = lam <= lp ? 'compact' : lam <= lr ? 'noncompact' : 'slender';
      Mnx = cls.flexF === 'compact' ? Fy * g.Zx : cls.flexF === 'noncompact' ? (0.021 * E / lam + Fy) * g.Sx : 0.33 * E / lam * g.Sx; Mny = Mnx;
    }
    let phiV;
    if (g.type === 'I') { const kv = 5.34, lw = g.lamW; let Cv = 1, ph = 0.9; if (lw <= 2.24 * rt) ph = 1.0; else if (lw > 1.10 * Math.sqrt(kv * E / Fy)) Cv = 1.10 * Math.sqrt(kv * E / Fy) / lw; phiV = ph * 0.6 * Fy * g.Aw * Cv / 1e3; }
    else phiV = 0.9 * 0.6 * Fy * g.Aw / 1e3;
    return { phiPc: 0.9 * Fcr * g.A / 1e3, phiPt: 0.9 * Fy * g.A / 1e3, phiMx: 0.9 * Mnx / 1e6, phiMy: 0.9 * Mny / 1e6, phiV, Q, sl, Fe, Fcr, Pe1x: Math.PI ** 2 * E * g.Ix / (L * L) / 1e3, Pe1y: Math.PI ** 2 * E * g.Iy / (L * L) / 1e3, cls };
  };
  // member forces per load set (all stations of all analysis elements of the member, in order)
  DS.steelDemand = (els, sets, n) => {
    const out = [];
    sets.forEach(ls => {
      const N = [], V2 = [], M2 = [], M3 = [];
      els.forEach(e => { const F = ls.F[e.tag]; if (!F) return; N.push(...comp(F, 0, n)); V2.push(...comp(F, 1, n)); M2.push(...comp(F, 4, n)); M3.push(...comp(F, 5, n)); });
      if (N.length) out.push({ k: ls.key, N, V2, M2, M3 });
    });
    return out;
  };
  // governing H1-1 / G2 ratio of a member with strengths st (from DS.steelStrength) for the demand dem (DS.steelDemand)
  DS.steelRatio = (st, dem) => {
    let w = { r: -1 };
    dem.forEach(({ k, N, V2, M2, M3 }) => {
      // Cm (A-8-4) = 0.6 − 0.4 M1/M2, M1/M2 positive in reverse (double) curvature
      const Cm = (A_) => { const a = A_[0], b = A_[A_.length - 1], Mx = Math.max(Math.abs(a), Math.abs(b)); if (Mx < 1e-9) return 1; const r = Math.min(Math.abs(a), Math.abs(b)) / Mx * (a * b < 0 ? 1 : -1); return 0.6 - 0.4 * r; };
      const cm3 = Cm(M3), cm2 = Cm(M2);
      for (let i = 0; i < N.length; i++) {
        const Pr = N[i], Pc = Pr < 0 ? st.phiPc : st.phiPt, pc = Math.max(0, -Pr);
        const B1x = pc > 0 ? (pc >= st.Pe1x ? Infinity : Math.max(1, cm3 / (1 - pc / st.Pe1x))) : 1, B1y = pc > 0 ? (pc >= st.Pe1y ? Infinity : Math.max(1, cm2 / (1 - pc / st.Pe1y))) : 1;
        const mr3 = Math.abs(M3[i]) * B1x, mr2 = Math.abs(M2[i]) * B1y;
        const pr = Math.abs(Pr) / Pc, mr = mr3 / st.phiMx + mr2 / st.phiMy, h1 = pr >= 0.2 ? pr + 8 / 9 * mr : pr / 2 + mr, rv = Math.abs(V2[i]) / st.phiV, r = Math.max(h1, rv);
        if (r > w.r) w = { r, k, P: Pr, M2: mr2, M3: mr3, V: V2[i], B1: Math.max(B1x, B1y), eq: rv > h1 ? 'G2 shear' : pr >= 0.2 ? 'H1-1a' : 'H1-1b' };
      }
    });
    return w;
  };
  // ======================= STEEL MOMENT CONNECTIONS (AISC 358-16) =======================
  // RBS (Ch. 5) and WUF-W (Ch. 8) for SMF: Mpr = Cpr·Ry·Fy·Ze, Cpr = (Fy + Fu)/(2Fy) ≤ 1.2 (§2.4.3); Ze = Z_RBS = Zx − 2c·tf(d − tf) at the RBS centre,
  // Zx for WUF-W; hinge at Sh = a + b/2 from the column face (RBS) or at the face (WUF-W, Sh = 0); Vu = 2Mpr/Lh + Vgravity (Lh between the hinges,
  // Vgravity from 1.2D + 1.0L of the linear dead / live cases); Mf = Mpr + Vu·Sh ≤ φd·Mpe with Mpe = Ry·Fy·Zx, φd = 1.0 (RBS).
  // Beam limits as summarised from AISC 358-16 §5.3.1 / §8.3.1 (rolled shapes): d ≤ W36 (920 mm); weight ≤ 447 kg/m (RBS) / 224 kg/m (WUF-W);
  // tf ≤ 44 mm (RBS) / 25 mm (WUF-W); clear span / depth ≥ 7 (SMF); AISC 341-16 highly ductile width-to-thickness. RBS cut a = 0.5–0.75bf,
  // b = 0.65–0.85d, c = 0.1–0.25bf. Panel zone, continuity plates, welds and column limits are not checked here.
  DS.steelConnLimits = (conn, g, kgm) => {
    const rbs = conn === 'RBS', fl = [];
    if (g.d > 920) fl.push('d > 920 mm (W36)');
    if (kgm > (rbs ? 447 : 224)) fl.push(`weight > ${rbs ? 447 : 224} kg/m`);
    if (g.tf > (rbs ? 44.5 : 25.4)) fl.push(`tf > ${rbs ? 44 : 25} mm`);
    return fl;
  };
  DS.steelConnection = (s, mt, Lmm, hc, Vg) => {
    const g = DS.steelGeo(s); if (!g || g.type !== 'I') return null;
    const Fy = +mt.fy || 250, Fu = +mt.fu || 0, E = +mt.E || 200000, Ry = +mt.Ry || (Fy <= 250 ? 1.5 : 1.1), rbs = s.conn === 'RBS';
    const Cpr = Fu > 0 ? Math.min(1.2, (Fy + Fu) / (2 * Fy)) : 1.2;
    const a = rbs ? (+s.rbsA || 0.625) * g.bf : 0, b = rbs ? (+s.rbsB || 0.75) * g.d : 0, c = rbs ? (+s.rbsC || 0.2) * g.bf : 0;
    const Ze = rbs ? g.Zx - 2 * c * g.tf * (g.d - g.tf) : g.Zx, Sh = rbs ? a + b / 2 : 0;
    const Mpr = Cpr * Ry * Fy * Ze / 1e6, Lclear = Lmm - hc, Lh = Lclear - 2 * Sh, Vu = 2 * Mpr * 1e3 / Lh + Vg, Mf = Mpr + Vu * Sh / 1e3, Mpe = Ry * Fy * g.Zx / 1e6;
    const st = DS.steelStrength(g, Fy, E, Lmm, 0), kgm = g.A * 7850e-6;
    const fl = DS.steelConnLimits(s.conn, g, kgm);
    if (Fu <= 0) fl.push('Fu not given: Cpr = 1.2');
    if (Lclear / g.d < 7) fl.push(`clear span / d = ${(Lclear / g.d).toFixed(1)} < 7 (SMF)`);
    const k = Math.sqrt(E / (Ry * Fy)); if (g.lamF > 0.32 * k) fl.push(`bf/2tf ${g.lamF.toFixed(1)} > ${(0.32 * k).toFixed(1)} (AISC 341 highly ductile)`);
    if (g.lamW > 2.57 * k) fl.push(`h/tw ${g.lamW.toFixed(1)} > ${(2.57 * k).toFixed(1)}`);
    if (rbs) { const ra = a / g.bf, rb = b / g.d, rc = c / g.bf;
      if (ra < 0.5 - 1e-9 || ra > 0.75 + 1e-9) fl.push('a outside 0.5–0.75bf'); if (rb < 0.65 - 1e-9 || rb > 0.85 + 1e-9) fl.push('b outside 0.65–0.85d'); if (rc < 0.1 - 1e-9 || rc > 0.25 + 1e-9) fl.push('c outside 0.1–0.25bf'); }
    const rM = rbs ? Mf / (1.0 * Mpe) : null, rV = Vu / st.phiV;
    return { g, Cpr, Ry, a, b, c, Ze, Sh, Mpr, Lh, Vu, Mf, Mpe, rM, rV, phiV: st.phiV, fl, ok: (rM == null || rM <= 1) && rV <= 1 && !fl.some(x => !/^Fu not given/.test(x)) };
  };
  DS.steelConnections = (R) => {
    const m = M(), n = R.nst || 3, rows = [], gfac = DS.gravitySets(R);
    byObject(R).forEach((els, fid) => {
      const f0 = els[0], s = m.frameSections.find(x => x.name === f0.sec); if (!s || f0.kind !== 'Beam' || !s.conn || s.conn === 'none') return;
      const mi = DS.memberInfo(fid), Lmm = mi.L || els.reduce((a, e) => a + (+e.L || 0), 0) * 1000;
      let Vg = 0; els.forEach(e => { const v = gravV(R, gfac, e.tag, n); if (v) Vg = Math.max(Vg, ...v.map(Math.abs)); });
      const o = DS.steelConnection(s, matOf(m, s.mat), Lmm, 0.5 * ((mi.hcI || 0) + (mi.hcJ || 0)), Vg); if (!o) return;   // hc: half the column depths at both ends
      rows.push([fid, s.name, s.conn, fix(o.Cpr, 3), fix(o.Ry, 2), Math.round(o.Ze / 1e3), s.conn === 'RBS' ? `${Math.round(o.a)} / ${Math.round(o.b)} / ${Math.round(o.c)}` : '', fix(o.Sh), fix(o.Mpr, 1), fix(o.Lh / 1000, 3), fix(Vg, 1), fix(o.Vu, 1), fix(o.Mf, 1), fix(o.Mpe, 1),
        o.rM == null ? '' : fix(o.rM, 3), fix(o.phiV, 1), fix(o.rV, 3), o.fl.join('; '), o.ok ? 'OK' : 'NOT OK']);
    });
    return { head: ['Beam', 'Section', 'Connection', 'Cpr', 'Ry', 'Ze (10³ mm³)', 'RBS a / b / c (mm)', 'Sh (mm)', 'Mpr (kNm)', 'Lh (m)', 'Vgravity (kN)', 'Vu at hinge (kN)', 'Mf at column face (kNm)', 'Mpe = RyFyZx (kNm)', 'Mf / φdMpe', 'φVn (kN)', 'Vu / φVn', 'remarks', 'Check'], rows,
      note: 'AISC 358-16 (SMF): Mpr = Cpr·Ry·Fy·Ze, Cpr = (Fy + Fu)/(2Fy) ≤ 1.2; RBS: Ze = Zx − 2c·tf(d − tf), Sh = a + b/2, Mf = Mpr + Vu·Sh ≤ φd·Mpe (φd = 1.0); WUF-W: hinge at the column face (Sh = 0). ' +
        'Vu = 2Mpr/Lh + Vgravity (1.2D + 1.0L of the linear dead / live cases; AISC uses 1.2D + f1L + 0.2S), Lh = clear span − 2Sh (clear span = length − half the column depths at both ends). Beam limits summarised from AISC 358-16 §5.3.1 / §8.3.1 and AISC 341-16 Table D1.1 (highly ductile). ' +
        'Not checked: panel zone (AISC 341 E3.6e), continuity plates, column-side limits, welds, shear tab, protected zone. Define the connection in the beam section (Moment connection). Nonlinear: Behavior = Hinge, Automatic IMK → Lignos & Krawinkler RBS / other-than-RBS hinge (at the joint; the RBS offset Sh is not modelled).' };
  };
  DS.steelFrames = (R) => {
    const m = M(), { sets, src } = DS.loadSets(R), n = R.nst || 3, rows = [], pdelta = !!(m.settings || {}).pdelta;
    byObject(R).forEach((els, fid) => {
      const f0 = els[0], s = m.frameSections.find(x => x.name === f0.sec); if (!s) return; const g = DS.steelGeo(s); if (!g) return;
      const mt = matOf(m, s.mat), Fy = +mt.fy || 250, E = +mt.E || 200000, L = els.reduce((a, e) => a + (+e.L || 0), 0) * 1000;
      const st = DS.steelStrength(g, Fy, E, L);
      const w = DS.steelRatio(st, DS.steelDemand(els, sets, n));
      const fl = []; if (st.cls.compF === 'slender' || st.cls.compW === 'slender') fl.push(`slender in compression (Q = ${st.Q.toFixed(3)})`);
      if (st.cls.flexF && st.cls.flexF !== 'compact') fl.push(`flange ${st.cls.flexF} in flexure`); if (st.cls.flexW && st.cls.flexW !== 'compact') fl.push(`web ${st.cls.flexW} in flexure`);
      if (st.sl > 200) fl.push('KL/r > 200');
      if (!pdelta && f0.kind === 'Column') fl.push('B2 not included: turn on P-Δ (Analysis Options)');
      rows.push([fid, s.name, f0.kind, fix(L / 1000, 3), w.k || '', fix(w.P, 1), fix(w.M3), fix(w.M2), fix(w.V, 1), fix(st.phiPc, 0), fix(st.phiPt, 0), fix(st.phiMx, 1), fix(st.phiMy, 1), fix(st.phiV, 0), fix(st.sl, 0), fix(st.Q, 3), fix(w.B1, 3),
        [st.cls.compF, st.cls.flexF].filter(Boolean).join(' / '), w.eq || '', fix(w.r, 3), fl.join('; '), w.r <= 1 ? 'OK' : 'NOT OK']);
    });
    return { head: ['Frame', 'Section', 'Type', 'L (m)', 'Governing combo', 'Pr (kN, − comp.)', 'Mr3 incl. B1 (kNm)', 'Mr2 incl. B1 (kNm)', 'Vr2 (kN)', 'φPn comp. (kN)', 'φPn tens. (kN)', 'φMn3 (kNm)', 'φMn2 (kNm)', 'φVn (kN)', 'KL/r', 'Q', 'B1', 'class (compression / flexure)', 'Equation', 'D/C ratio', 'remarks', 'Check'], rows,
      note: `AISC 360-16 LRFD (identical to SNI 1729:2020): Table B4.1 classes; E3 with E7 reduction Q (K = 1, L = member length); D2; F2 (LTB, Lb = L, Cb = 1), F3 flange local buckling, web noncompact/slender → My (F4/F5 simplified), F6, F7, F8; G2 (Cv1); H1-1; ` +
        `B1 = Cm/(1 − Pr/Pe1) ≥ 1, Cm = 0.6 − 0.4 M1/M2 from the member end moments (Appendix 8). ${pdelta ? 'B2: P-Δ is in the analysis.' : 'B2 NOT included — turn on P-Δ in Analysis Options for sway effects.'} Forces from the ${src === 'combos' ? 'chosen load combinations' : 'linear load cases'}. Not included: connections, seismic provisions SNI 7860.` };
  };
})(window);
