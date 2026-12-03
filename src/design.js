/* OpenSees Studio — member design checks from the analysis results (load combinations).
   Concrete frames: SNI 2847:2019 (= ACI 318-19), rectangular RC beams and columns.
   Steel frames: SNI 1729:2020 (= AISC 360-16, LRFD), I, box and pipe sections.
   Forces: frame stations of every chosen combination (or the linear cases when no combination exists), envelope MAX / MIN.
   Units in: kN, kNm, sections mm, materials MPa. Not included (stated in the tables): capacity design (Mpr, Ve), torsion,
   second-order amplification B1/B2 (use P-Δ in the analysis), slenderness of RC columns, local buckling of slender steel elements. */
(function (G) {
  const OS = G.OS;
  const A = () => OS.App, M = () => OS.App.M;
  const DS = OS.Design = {};
  const COMP = ['N', 'V2', 'V3', 'T', 'M2', 'M3'];
  const matOf = (m, n) => m.materials.find(x => x.name === n) || {};

  // forces of every analysis frame element for the chosen combinations: [{key, sd, F: {tag: [6·nst]}}]
  DS.loadSets = (R) => {
    const S = (OS.Tables && OS.Tables.st) ? OS.Tables.st : {}, combos = Object.keys(R.combos || {});
    let keys = (S.combos || combos).filter(k => combos.includes(k));
    let src = 'combos';
    if (!keys.length) { keys = Object.keys(R.cases).filter(k => R.cases[k].forces && /Linear|Response/.test(R.cases[k].caseType || '')); src = 'cases'; }
    const out = []; keys.forEach(k => { const r = (R.combos || {})[k] || R.cases[k]; if (!r || !r.forces) return; Object.keys(r.forces).forEach(sd => out.push({ key: k, sd, F: r.forces[sd] })); });
    return { sets: out, src };
  };
  const byObject = (R) => { const g = new Map(); (R.model.frames || []).forEach(f => { if (!g.has(f.fid)) g.set(f.fid, []); g.get(f.fid).push(f); }); return g; };
  const comp = (F, k, n) => F.slice(k * n, k * n + n);

  // ---------------- concrete ----------------
  const asReq = (Mu, b, d, fc, fy) => { // Mu kNm → As mm² (φ = 0.9, singly reinforced, rectangular stress block)
    const Mn = Math.abs(Mu) * 1e6 / 0.9; if (Mn <= 0) return 0;
    const k = fy / (2 * 0.85 * fc * b), disc = d * d - 4 * k * Mn / fy; // As² k − As d + Mn/fy = 0  →  As = (d − √(d² − 4k·Mn/fy)) / 2k
    return disc < 0 ? Infinity : (d - Math.sqrt(disc)) / (2 * k);
  };
  const phiMn = (As, b, d, fc, fy) => { const a = As * fy / (0.85 * fc * b); return 0.9 * As * fy * (d - a / 2) / 1e6; };
  DS.concreteBeams = (R) => {
    const m = M(), { sets, src } = DS.loadSets(R), n = R.nst || 3, rows = [];
    byObject(R).forEach((els, fid) => {
      const f0 = els[0], s = m.frameSections.find(x => x.name === f0.sec); if (!s || s.shape !== 'RectRC' || f0.kind !== 'Beam') return;
      const fc = +matOf(m, s.mat).fc || 30, fy = +matOf(m, s.rebarMat).fy || 420, fyt = fy, b = +s.b, hh = +s.h, cov = +s.cover || 40, db = +s.dia || 19, dt = +s.tie || 10;
      const d = hh - cov - dt - db / 2, bars = OS.rebarBars ? OS.rebarBars(s) : [], ymax = Math.max(...bars.map(q => q[0]), 0), AsP = bars.filter(q => Math.abs(q[0] - ymax) < 1).reduce((a, q) => a + q[2], 0) || (+s.nbB || 2) * Math.PI * db * db / 4;   // bars of the outer layer (one face)
      let mp = { v: 0 }, mn = { v: 0 }, vu = { v: 0 };
      sets.forEach(ls => els.forEach(e => { const F = ls.F[e.tag]; if (!F) return; comp(F, 5, n).forEach(v => { if (v > mp.v) mp = { v, k: ls.key }; if (v < mn.v) mn = { v, k: ls.key }; }); comp(F, 1, n).forEach(v => { if (Math.abs(v) > vu.v) vu = { v: Math.abs(v), k: ls.key }; }); }));
      const asMin = Math.max(0.25 * Math.sqrt(fc) / fy, 1.4 / fy) * b * d;
      const reqP = Math.max(asReq(mp.v, b, d, fc, fy), mp.v > 0 ? asMin : 0), reqN = Math.max(asReq(mn.v, b, d, fc, fy), mn.v < 0 ? asMin : 0);
      const capM = phiMn(AsP, b, d, fc, fy);
      const Vc = 0.17 * Math.sqrt(fc) * b * d / 1e3, legs = +s.legsX || 2, Av = legs * Math.PI * dt * dt / 4, sp = +s.sTie || 150;
      const Vs = Av * fyt * d / sp / 1e3, Vsmax = 0.66 * Math.sqrt(fc) * b * d / 1e3, phiVn = 0.75 * (Vc + Math.min(Vs, Vsmax));
      const avsReq = Math.max(0, (vu.v / 0.75 - Vc) * 1e3 / (fyt * d)), avsMin = Math.max(0.062 * Math.sqrt(fc), 0.35) * b / fyt;
      const ratio = Math.max(Math.abs(mp.v) / capM, Math.abs(mn.v) / capM, vu.v / phiVn);
      rows.push([fid, s.name, +(mp.v).toFixed(2), mp.k || '', +(mn.v).toFixed(2), mn.k || '', Math.round(reqP), Math.round(reqN), Math.round(AsP), +capM.toFixed(1), +vu.v.toFixed(2), vu.k || '',
        +(Math.max(avsReq, vu.v > 0.5 * 0.75 * Vc ? avsMin : 0)).toFixed(3), +(Av / sp).toFixed(3), +phiVn.toFixed(1), +ratio.toFixed(3), !isFinite(reqP) || !isFinite(reqN) ? 'SECTION TOO SMALL' : ratio <= 1 ? 'OK' : 'NOT OK']);
    });
    return { head: ['Beam', 'Section', 'M3 max (+) kNm', 'combo', 'M3 min (−) kNm', 'combo', 'As req for M+ (mm²)', 'As req for M− (mm²)', 'As provided per face (mm²)', 'φMn (kNm)', 'Vu (kN)', 'combo', 'Av/s req (mm²/mm)', 'Av/s provided', 'φVn (kN)', 'D/C ratio', 'Check'], rows,
      note: `SNI 2847:2019 §9, §22: φ = 0.9 flexure (singly reinforced, rectangular block), As,min = max(0.25√f′c, 1.4)/fy·b·d; shear φ = 0.75, Vc = 0.17√f′c·bw·d, Vs ≤ 0.66√f′c·bw·d. Forces from the ${src === 'combos' ? 'chosen load combinations' : 'linear load cases (no combinations defined)'}. ` +
        'Not included: capacity-design shear Ve from Mpr (SNI 2847 §18.6.5), torsion, flange width, compression steel. M3 sign follows the element local axes (+ / − are the two faces).' };
  };
  DS.concreteColumns = (R) => {
    const m = M(), { sets, src } = DS.loadSets(R), n = R.nst || 3, rows = [], X = OS.PostX;
    byObject(R).forEach((els, fid) => {
      const f0 = els[0], s = m.frameSections.find(x => x.name === f0.sec); if (!s || !/RectRC|CircRC/.test(s.shape) || f0.kind !== 'Column') return;
      const fc = +matOf(m, s.mat).fc || 30, fy = +matOf(m, s.rebarMat).fy || 420;
      const p = OS.secProps(s), Ag = p.A * 1e6; // mm²
      const ic = OS.Mat.interaction(m, s, 'z') || [], P0 = -Math.min(...ic.map(q => q[1]), 0);  // kN, nominal squash load (compression +)
      const phiPmax = 0.65 * 0.8 * P0;
      const Ast = (OS.rebarBars ? OS.rebarBars(s) : []).reduce((a, q) => a + q[2], 0);   // mm²
      // balanced point ≈ axial load at the largest Mn of the curve
      let Nb = 0, best = 0; ic.forEach(([mm, nn]) => { if (Math.abs(mm) > best) { best = Math.abs(mm); Nb = nn; } });
      const phiOf = (N) => { const Pc = -N; if (Pc >= -Nb) return 0.65; if (Pc <= 0) return 0.9; return 0.9 - 0.25 * Pc / Math.max(1e-9, -Nb); };
      let g = { r: -1 };
      sets.forEach(ls => els.forEach(e => { const F = ls.F[e.tag]; if (!F) return; const N = comp(F, 0, n), M2 = comp(F, 4, n), M3 = comp(F, 5, n);
        for (let i = 0; i < n; i++) { const ph = phiOf(N[i]), m3 = X.mnAt(m, s, 'z', N[i]) * ph, m2 = X.mnAt(m, s, 'y', N[i]) * ph;
          const rP = Math.max(0, -N[i]) / phiPmax, rM = (m3 > 0 ? Math.abs(M3[i]) / m3 : Infinity) + (m2 > 0 ? Math.abs(M2[i]) / m2 : Infinity), r = Math.max(rP, rM);
          if (r > g.r) g = { r, k: ls.key, sd: ls.sd, Pu: -N[i], M2: M2[i], M3: M3[i], m2, m3, ph }; } }));
      let vmax = { v2: 0, v3: 0 }; sets.forEach(ls => els.forEach(e => { const F = ls.F[e.tag]; if (!F) return; comp(F, 1, n).forEach(v => { vmax.v2 = Math.max(vmax.v2, Math.abs(v)); }); comp(F, 2, n).forEach(v => { vmax.v3 = Math.max(vmax.v3, Math.abs(v)); }); }));
      const rho = Ast / Ag;
      rows.push([fid, s.name, g.k || '', +(g.Pu || 0).toFixed(1), +(g.M2 || 0).toFixed(2), +(g.M3 || 0).toFixed(2), +(g.m2 || 0).toFixed(1), +(g.m3 || 0).toFixed(1), +(g.ph || 0).toFixed(3), +phiPmax.toFixed(0), +(rho * 100).toFixed(2), +vmax.v2.toFixed(1), +vmax.v3.toFixed(1), +g.r.toFixed(3),
        rho < 0.01 ? 'ρ < 1 %' : rho > 0.08 ? 'ρ > 8 %' : g.r <= 1 ? 'OK' : 'NOT OK']);
    });
    return { head: ['Column', 'Section', 'Governing combo', 'Pu (kN, + comp.)', 'Mu2 (kNm)', 'Mu3 (kNm)', 'φMn2 at Pu', 'φMn3 at Pu', 'φ', 'φPn,max (kN)', 'ρ (%)', 'Vu2 max (kN)', 'Vu3 max (kN)', 'D/C ratio', 'Check'], rows,
      note: `SNI 2847:2019 §10, §22.4: Mn(Pu) from the fiber P–M diagram (εcu = 0.003, material curves); φ = 0.65 compression-controlled → 0.90 at Pu = 0 (linear between the balanced load and 0); φPn,max = 0.65·0.80·P0; biaxial: Mu2/φMn2 + Mu3/φMn3 ≤ 1 (linear, conservative). ρ limits 1–8 %. Forces from the ${src === 'combos' ? 'chosen load combinations' : 'linear load cases'}. ` +
        'Not included: slenderness moment magnification (use P-Δ in the analysis), capacity-design shear, strong column–weak beam (separate table).' };
  };

  // ---------------- steel ----------------
  const steelGeo = (s) => { // mm, mm², mm³, mm⁴
    if (s.shape === 'ISteel') { const d = +s.d, bf = +s.bf, tf = +s.tf, tw = +s.tw, hw = d - 2 * tf, A = 2 * bf * tf + hw * tw;
      const Ix = (bf * d ** 3 - (bf - tw) * hw ** 3) / 12, Iy = 2 * tf * bf ** 3 / 12 + hw * tw ** 3 / 12, Zx = bf * tf * (d - tf) + tw * hw * hw / 4, Zy = tf * bf * bf / 2 + hw * tw * tw / 4;
      const J = (2 * bf * tf ** 3 + hw * tw ** 3) / 3, ho = d - tf, Cw = Iy * ho * ho / 4, Sx = 2 * Ix / d, Sy = 2 * Iy / bf, ry = Math.sqrt(Iy / A), rx = Math.sqrt(Ix / A), rts = Math.sqrt(Math.sqrt(Iy * Cw) / Sx);
      return { A, Ix, Iy, Zx, Zy, Sx, Sy, J, ho, rx, ry, rts, Aw: d * tw, I: true, lamF: bf / (2 * tf), lamW: hw / tw }; }
    if (s.shape === 'Box') { const d = +s.d, b = +s.b, t = +s.t, A = b * d - (b - 2 * t) * (d - 2 * t), Ix = (b * d ** 3 - (b - 2 * t) * (d - 2 * t) ** 3) / 12, Iy = (d * b ** 3 - (d - 2 * t) * (b - 2 * t) ** 3) / 12;
      const Zx = b * d * d / 4 - (b - 2 * t) * (d - 2 * t) ** 2 / 4, Zy = d * b * b / 4 - (d - 2 * t) * (b - 2 * t) ** 2 / 4;
      return { A, Ix, Iy, Zx, Zy, Sx: 2 * Ix / d, Sy: 2 * Iy / b, rx: Math.sqrt(Ix / A), ry: Math.sqrt(Iy / A), Aw: 2 * d * t, lamF: (b - 3 * t) / t, lamW: (d - 3 * t) / t }; }
    if (s.shape === 'Pipe') { const D = +s.D, t = +s.t, Di = D - 2 * t, A = Math.PI / 4 * (D * D - Di * Di), I = Math.PI / 64 * (D ** 4 - Di ** 4), Z = (D ** 3 - Di ** 3) / 6;
      return { A, Ix: I, Iy: I, Zx: Z, Zy: Z, Sx: 2 * I / D, Sy: 2 * I / D, rx: Math.sqrt(I / A), ry: Math.sqrt(I / A), Aw: A / 2, lamF: D / t, lamW: D / t, pipe: true }; }
    return null;
  };
  DS.steelFrames = (R) => {
    const m = M(), { sets, src } = DS.loadSets(R), n = R.nst || 3, rows = [];
    byObject(R).forEach((els, fid) => {
      const f0 = els[0], s = m.frameSections.find(x => x.name === f0.sec); if (!s) return; const g = steelGeo(s); if (!g) return;
      const mt = matOf(m, s.mat), Fy = +mt.fy || 250, E = +mt.E || 200000, L = els.reduce((a, e) => a + (+e.L || 0), 0) * 1000; // mm
      // compression (E3): K = 1, L = member length
      const slx = L / g.rx, sly = L / g.ry, sl = Math.max(slx, sly), Fe = Math.PI ** 2 * E / (sl * sl), Fcr = sl <= 4.71 * Math.sqrt(E / Fy) ? Math.pow(0.658, Fy / Fe) * Fy : 0.877 * Fe;
      const phiPc = 0.9 * Fcr * g.A / 1e3, phiPt = 0.9 * Fy * g.A / 1e3;
      // flexure (F2 for I about the strong axis, Lb = L, Cb = 1; F6 weak axis; F7 / F8 box / pipe plastic)
      let Mnx = Fy * g.Zx;
      if (g.I) { const Lp = 1.76 * g.ry * Math.sqrt(E / Fy), c = 1, Lr = 1.95 * g.rts * (E / (0.7 * Fy)) * Math.sqrt(g.J * c / (g.Sx * g.ho) + Math.sqrt((g.J * c / (g.Sx * g.ho)) ** 2 + 6.76 * (0.7 * Fy / E) ** 2));
        if (L > Lp && L <= Lr) Mnx = Math.min(Mnx, Mnx - (Mnx - 0.7 * Fy * g.Sx) * (L - Lp) / (Lr - Lp));
        else if (L > Lr) { const Fcr2 = Math.PI ** 2 * E / (L / g.rts) ** 2 * Math.sqrt(1 + 0.078 * g.J * c / (g.Sx * g.ho) * (L / g.rts) ** 2); Mnx = Math.min(Mnx, Fcr2 * g.Sx); } }
      const Mny = g.I ? Math.min(Fy * g.Zy, 1.6 * Fy * g.Sy) : Fy * g.Zy;
      const phiMx = 0.9 * Mnx / 1e6, phiMy = 0.9 * Mny / 1e6, phiV = 0.9 * 0.6 * Fy * g.Aw / 1e3;
      const lim = g.pipe ? 0.07 * E / Fy : g.I ? 0.38 * Math.sqrt(E / Fy) : 1.12 * Math.sqrt(E / Fy), compact = g.lamF <= lim;
      let w = { r: -1 };
      sets.forEach(ls => els.forEach(e => { const F = ls.F[e.tag]; if (!F) return; const N = comp(F, 0, n), V2 = comp(F, 1, n), M2 = comp(F, 4, n), M3 = comp(F, 5, n);
        for (let i = 0; i < n; i++) { const Pr = N[i], Pc = Pr < 0 ? phiPc : phiPt, pr = Math.abs(Pr) / Pc, mr = Math.abs(M3[i]) / phiMx + Math.abs(M2[i]) / phiMy;
          const r = Math.max(pr >= 0.2 ? pr + 8 / 9 * mr : pr / 2 + mr, Math.abs(V2[i]) / phiV);
          if (r > w.r) w = { r, k: ls.key, P: Pr, M2: M2[i], M3: M3[i], V: V2[i], eq: Math.abs(V2[i]) / phiV > (pr >= 0.2 ? pr + 8 / 9 * mr : pr / 2 + mr) ? 'shear G2' : pr >= 0.2 ? 'H1-1a' : 'H1-1b' }; } }));
      rows.push([fid, s.name, f0.kind, +(L / 1000).toFixed(3), w.k || '', +(w.P || 0).toFixed(1), +(w.M3 || 0).toFixed(2), +(w.M2 || 0).toFixed(2), +(w.V || 0).toFixed(1), +phiPc.toFixed(0), +phiPt.toFixed(0), +phiMx.toFixed(1), +phiMy.toFixed(1), +phiV.toFixed(0), +sl.toFixed(0), compact ? 'compact flange' : 'NON-COMPACT flange (Mn not reduced here)', w.eq || '', +w.r.toFixed(3), w.r <= 1 ? 'OK' : 'NOT OK']);
    });
    return { head: ['Frame', 'Section', 'Type', 'L (m)', 'Governing combo', 'Pr (kN, − comp.)', 'Mr3 (kNm)', 'Mr2 (kNm)', 'Vr2 (kN)', 'φPn comp. (kN)', 'φPn tens. (kN)', 'φMn3 (kNm)', 'φMn2 (kNm)', 'φVn (kN)', 'KL/r', 'Local buckling', 'Equation', 'D/C ratio', 'Check'], rows,
      note: `SNI 1729:2020 / AISC 360-16 LRFD: E3 (K = 1, L = member length), D2 yielding, F2 lateral-torsional buckling with Lb = member length and Cb = 1 (conservative), F6 / F7 / F8, G2 (Cv = 1, φ = 0.9), H1-1. Forces from the ${src === 'combos' ? 'chosen load combinations' : 'linear load cases'}. ` +
        'Not included: B1/B2 amplification (use P-Δ in the analysis), slender-element reduction (flagged), connection and seismic provisions (SNI 7860).' };
  };
})(window);
