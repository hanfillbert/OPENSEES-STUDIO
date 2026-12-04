/* OpenSees Studio — automatic member design (roadmap phase G).
   From the forces of the last analysis (chosen load combinations, as the design checks), the program proposes:
     · RC beams of special moment frames (ACI 318-19 §9, §18.6): top / bottom bars, hoops (legs, spacing);
     · RC columns of special moment frames (ACI 318-19 §10, §18.7): longitudinal bars from P–M–M, strong column – weak beam
       ΣMnc ≥ 1.2ΣMnb (§18.7.3.2) with the designed beams, hoops from Ash (§18.7.5.4), spacing limits and capacity shear (§18.7.6);
     · steel members (AISC 360-16 Ch. E–H, AISC 341-16 for SMF / SCBF): the lightest profile of the database that passes.
   Apply creates one section per distinct design, assigns it and can switch the designed members to a nonlinear model
   (fiber sections with Mander confinement from the designed hoops, automatic IMK hinges, steel fiber material).
   Units: sections mm, materials MPa, forces kN / kNm. The analysis forces depend on the stiffness, so after Apply run the
   analysis again and redesign until nothing changes (the dialog counts the changed members). */
(function (G) {
  const OS = G.OS;
  const AD = OS.AutoDesign = {};
  const Ab = d => Math.PI * d * d / 4;
  const floorTo = (x, st) => Math.floor(x / st + 1e-9) * st;
  const matOf = (m, n) => (m.materials || []).find(x => x.name === n) || {};
  AD.defaults = { bars: [16, 19, 22, 25, 29, 32], ties: [10, 13], sStep: 25, sMin: 75, rhoMaxCol: 0.04, rhoMaxBeam: 0.025, scwb: true, seismic: 'SMF', beamLbBraced: true };

  // detailing level from the options: opt.rc 'SMF' | 'IMF' | 'OMF' (ACI 318-19 §18.6–18.8 / §18.4 / §18.3), opt.steel 'SMF' | 'IMF' | 'OMF' | 'SCBF' | 'OCBF' | 'EBF' | 'BRBF' | 'none';
  // older callers give opt.seismic ('SMF' | 'IMF' | 'none')
  AD.rcLevel = (opt) => opt.rc || (opt.seismic === 'IMF' ? 'IMF' : opt.seismic === 'none' ? 'OMF' : 'SMF');
  AD.steelLevel = (opt) => opt.steel || (opt.seismic === 'none' ? 'none' : opt.seismic || 'SMF');
  // AISC 341-16 Table D1.1 member ductility per system and member kind (hd highly, md moderately ductile, null: AISC 360 only):
  // SMF beams / columns hd (§E3.5a), IMF md (§E2.5a), OMF none; SCBF beams, columns, braces hd (§F2.5a); OCBF braces md (§F1.5a);
  // EBF / BRBF: links and buckling-restrained braces are not designed by the program (AISC 360 strength only)
  AD.steelDuct = { SMF: { Beam: 'hd', Column: 'hd', Brace: 'hd' }, IMF: { Beam: 'md', Column: 'md', Brace: 'md' }, OMF: {}, SCBF: { Beam: 'hd', Column: 'hd', Brace: 'hd' }, OCBF: { Brace: 'md' }, EBF: {}, BRBF: {}, none: {} };

  // ======================= RC BEAMS (ACI 318-19 §9, §18.6) =======================
  // env: { Mpos, Mneg (≤ 0), Vu, Tu, Vg } kN, kNm; info: { L, hcI, hcJ } mm. Returns the lightest bar / hoop layout that passes.
  AD.beam = (s, fc, fy, env, info, opt) => {
    opt = Object.assign({}, AD.defaults, opt); const DS = OS.Design, rc = AD.rcLevel(opt); info = Object.assign({}, info, { sys: rc });
    const b = +s.b, h = +s.h, cov = +s.cover || 40, best = { score: Infinity }, why = new Set();
    for (const dt of opt.ties) for (const db of opt.bars) {
      const d = h - cov - dt - db / 2, asMin = Math.max(0.25 * Math.sqrt(fc) / fy, 1.4 / fy) * b * d;   // §9.6.1.2, both faces (§18.6.3.1)
      const aT = DS.asReq(env.Mneg, b, d, fc, fy), aB = DS.asReq(env.Mpos, b, d, fc, fy);
      if (!isFinite(aT) || !isFinite(aB)) { why.add('flexure: section too small (compression block exceeds the depth)'); continue; }
      let nT = Math.max(2, Math.ceil(Math.max(asMin, aT) / Ab(db) - 1e-9)), nB = Math.max(2, Math.ceil(Math.max(asMin, aB) / Ab(db) - 1e-9));
      // §25.2.1 clear spacing ≥ max(25 mm, db) in a layer; up to two layers (second layer ≥ 2 bars, §25.2.2)
      let n1 = 2; while ((b - 2 * cov - 2 * dt - (n1 + 1) * db) / n1 >= Math.max(25, db)) n1++;
      const fits = (n) => n <= 2 * n1 && n1 >= 2;
      const split = (n) => n <= n1 ? [n, 0] : n - n1 >= 2 ? [n1, n - n1] : [n - 2, 2];
      for (let it = 0; it < 30; it++) {
        if (!fits(nT) || !fits(nB)) { why.add('the bars do not fit in two layers (beam too narrow or the moment too large)'); break; }
        const [t1, t2] = split(nT), [b1, b2] = split(nB);
        const sc = Object.assign({}, s, { dia: db, tie: dt, nbTop: t1, nbTop2: t2, nbBot: b1, nbBot2: b2, nbB: Math.max(t1, b1), nbH: 2, sTie: 100, legsX: 2 });
        const o = DS.beamCheck(sc, fc, fy, env, info);
        if (o.phiMnB < (rc === 'SMF' ? 0.5 : rc === 'IMF' ? 1 / 3 : 0) * o.phiMnT) { nB++; continue; }   // M+ ≥ ½M− (§18.6.3.2, SMF) / ⅓M− (§18.4.2.2, IMF) at the face
        if (o.epsT < 0.005) { why.add('εt < 0.005: needs compression steel or a deeper section'); break; }
        if (o.ratios['flexure M+'] > 1) { nB++; continue; } if (o.ratios['flexure M−'] > 1) { nT++; continue; }
        if (rc === 'SMF' && o.rhoMax > opt.rhoMaxBeam) { why.add(`ρ > ${opt.rhoMaxBeam}`); break; }
        if (o.torsionLim > 1) { why.add('torsion: section too small (§22.7.7.1)'); break; }
        // torsion longitudinal steel Al: one third added to the top, one third to the bottom, one third as side bars (nbH = 3)
        let nbH = 2; if (o.alReq > 0) { const add = o.alReq / 3; nT = Math.max(nT, Math.ceil((o.reqT + add) / Ab(db))); nB = Math.max(nB, Math.ceil((o.reqB + add) / Ab(db))); nbH = 3; if (!fits(nT) || !fits(nB)) break; }
        // hoops: Av/s ≥ max(shear incl. capacity design Ve, torsion 2At/s, Av,min); s ≤ min(d/4, 6db, 150) in 2h (§18.6.4.4)
        const [T1, T2] = split(nT), [B1, B2] = split(nB);
        const sc2 = Object.assign({}, sc, { nbTop: T1, nbTop2: T2, nbBot: B1, nbBot2: B2, nbB: Math.max(T1, B1), nbH }), o2 = DS.beamCheck(sc2, fc, fy, env, info);
        const need = Math.max(o2.transReq, o2.avsMin), Vsmax = 0.66 * Math.sqrt(fc) * b * d / 1e3;
        if (Math.max(o2.Ve / 0.75 - o2.VcE, env.Vu / 0.75 - o2.Vc) > Vsmax) { why.add('shear: Vs > 0.66√f′c·bw·d, enlarge the section'); break; }
        let pick = null;
        for (const legs of [2, 3, 4]) { if (legs > Math.max(nT, nB)) break; const sp = floorTo(Math.min(legs * Ab(dt) / Math.max(need, 1e-9), o2.sMaxH), opt.sStep); if (sp >= opt.sMin) { pick = { legs, sp }; break; } }
        if (!pick) { why.add('hoops: spacing below the minimum with 4 legs'); break; }
        const fin = Object.assign({}, sc2, { legsX: pick.legs, legsY: pick.legs, sTie: pick.sp }), oc = DS.beamCheck(fin, fc, fy, env, info);
        if (!oc.ok) { why.add('final check not OK: ' + oc.gov[0]); break; }
        const nbar = nT + nB + 2 * (nbH - 2), steel = (nbar * Ab(db) + pick.legs * Ab(dt) * (b + h) / pick.sp) * (1 + 0.03 * nbar);   // steel per mm of beam, +3 % per bar (fewer, larger bars preferred)
        if (steel < best.score) Object.assign(best, { score: steel, sec: fin, check: oc, nT, nB, db, dt, legs: pick.legs, sp: pick.sp, nbH, lay: [T1, T2, B1, B2] });
        break;
      }
    }
    if (!best.sec) return { fail: [...why].join('; ') || 'no bar layout fits in one layer — enlarge the section' };
    const [T1, T2, B1, B2] = best.lay, cnt = (a, c) => c ? `${a}+${c}` : `${a}`;
    best.label = `T${cnt(T1, T2)}D${best.db} B${cnt(B1, B2)}D${best.db}${best.nbH > 2 ? ' S2D' + best.db : ''} D${best.dt}-${best.sp}${best.legs > 2 ? '(' + best.legs + ')' : ''}`;
    best.Mn = { pos: OS.Design.mn(best.check.AsB, b, best.check.d, fc, fy), neg: OS.Design.mn(best.check.AsT, b, best.check.d, fc, fy) };   // nominal (φ = 1) for strong column – weak beam
    return best;
  };

  // ======================= RC COLUMNS (ACI 318-19 §10, §18.7) =======================
  // rectangular layouts nbB × nbH (bars along the b face / along the h face) sorted by steel area
  AD.columnLayouts = (s, opt) => {
    const b = +s.b, h = +s.h, cov = +s.cover || 40, out = [];
    for (const db of opt.bars) for (const dt of opt.ties) {
      const clr = (w, n) => (w - 2 * cov - 2 * dt - n * db) / (n - 1), smin = Math.max(40, 1.5 * db);   // §25.2.3
      for (let nb = 2; nb <= 12; nb++) for (let nh = 2; nh <= 12; nh++) {
        if (clr(b, nb) < smin || clr(h, nh) < smin) continue;
        const n = 2 * nb + 2 * (nh - 2), Ast = n * Ab(db), rho = Ast / (b * h);
        if (rho < 0.01 || rho > opt.rhoMaxCol) continue;
        if (Math.abs(clr(b, nb) - clr(h, nh)) > 1.0 * Math.max(clr(b, nb), clr(h, nh))) continue;   // keep the bar spacing similar on both faces
        out.push({ db, dt, nb, nh, n, Ast, rho, imb: Math.abs(clr(b, nb) - clr(h, nh)) });
      }
    }
    return out.sort((p, q) => p.Ast - q.Ast || p.n - q.n || p.imb - q.imb);
  };
  // hoops of a column (§18.7.5): legs from §25.7.2.3 (every corner and alternate bar, none farther than 150 mm clear) and
  // §18.7.5.2 (hx ≤ 350 mm; every bar and hx ≤ 200 mm when Pu > 0.3Ag f′c or f′c > 70); Ash from Table 18.7.5.4;
  // s ≤ min(least dimension/4, 6db, so) with so = 100 + (350 − hx)/3 within 100…150 mm (§18.7.5.3).
  AD.columnHoops = (s, L, fc, fyt, PuMax, opt) => {
    const b = +s.b, h = +s.h, cov = +s.cover || 40, db = L.db, dt = L.dt, Ag = b * h, bcB = b - 2 * cov, bcH = h - 2 * cov, Ach = bcB * bcH, rc = AD.rcLevel(opt || {});
    const high = rc === 'SMF' && (PuMax * 1e3 > 0.3 * Ag * fc || fc > 70);
    const legsFor = (nbars, w) => {   // legs crossing the face that carries nbars bars, w = core width along that face
      const clear = (w - 2 * dt - nbars * db) / (nbars - 1);
      let legs = high || clear > 150 ? nbars : Math.max(2, Math.ceil((nbars + 1) / 2));
      while (rc === 'SMF' && legs < nbars && w / (legs - 1) > (high ? 200 : 350)) legs++;   // hx limits of §18.7.5.2 (SMF only)
      return { legs, hx: w / (legs - 1) };
    };
    const X = legsFor(L.nb, bcB), Y = legsFor(L.nh, bcH), hx = Math.max(X.hx, Y.hx);
    const nl = (X.legs - 2) * 2 + (Y.legs - 2) * 2 + 4, kf = Math.max(1, fc / 175 + 0.6), kn = nl / Math.max(1, nl - 2);
    const ratio = Math.max(0.3 * (Ag / Ach - 1) * fc / fyt, 0.09 * fc / fyt, high ? 0.2 * kf * kn * PuMax * 1e3 / (fyt * Ach) : 0);   // Ash/(s·bc)
    const so = Math.min(150, Math.max(100, 100 + (350 - hx) / 3)), sLim = Math.min(Math.min(b, h) / 4, 6 * db, so);
    // legsX: legs parallel to h, counted along b → Ash crosses the core width bc = bcB (core dimension perpendicular to these legs)
    const sAsh = Math.min(X.legs * Ab(dt) / (ratio * bcB), Y.legs * Ab(dt) / (ratio * bcH));
    if (rc !== 'SMF') {   // IMF §18.4.3.3: so ≤ min(8db, 24dt, c/2, 300) over lo; OMF §25.7.2.1: s ≤ min(16db, 48dt, least dimension); no Ash
      const lim = rc === 'IMF' ? Math.min(8 * db, 24 * dt, Math.min(b, h) / 2, 300) : Math.min(16 * db, 48 * dt, Math.min(b, h));
      return { legsX: X.legs, legsY: Y.legs, hx, so: lim, sLim: lim, sAsh: Infinity, ratio: 0, high, s: floorTo(lim, opt.sStep) };
    }
    return { legsX: X.legs, legsY: Y.legs, hx, so, sLim, sAsh, ratio, high, s: floorTo(Math.min(sLim, sAsh), opt.sStep) };
  };
  // demand D from OS.Design.columnDemand; req: { z: kNm, y: kNm } required nominal Mnc per axis (strong column – weak beam)
  AD.column = (s, fc, fy, D, req, opt) => {
    opt = Object.assign({}, AD.defaults, opt); const DS = OS.Design;
    if (s.shape !== 'RectRC') return { fail: 'only rectangular RC columns are designed' };
    const lays = AD.columnLayouts(s, opt), why = new Set();
    if (!lays.length) return { fail: `no layout with ρ between 1 % and ${opt.rhoMaxCol * 100} % fits — check b, h, cover` };
    const PuMax = Math.max(0, ...D.pts.map(q => q.Pu)), PuMin = Math.min(...D.pts.map(q => q.Pu));
    // the few governing points for a quick pre-check (ratio with the first layout), the full check runs on the pick
    const s0 = Object.assign({}, s, { dia: lays[0].db, nbB: lays[0].nb, nbH: lays[0].nh, nbTop: 0, nbBot: 0 });
    const r0 = D.pts.map(q => { const a3 = DS.aciPM(s0, fc, fy, 'z', q.Pu), a2 = DS.aciPM(s0, fc, fy, 'y', q.Pu); return { q, r: q.M3 / Math.max(1e-9, a3.Mn * a3.phi) + q.M2 / Math.max(1e-9, a2.Mn * a2.phi) }; });
    const keyPts = r0.sort((a, c) => c.r - a.r).slice(0, 8).map(x => x.q).concat(D.pts.filter(q => q.Pu === PuMax || q.Pu === PuMin).slice(0, 2));
    const rc = AD.rcLevel(opt); D = Object.assign({}, D, { sys: rc }); if (rc !== 'SMF') req = null;   // strong column – weak beam only for SMF (§18.7.3)
    const Dq = Object.assign({}, D, { pts: keyPts });
    for (const L of lays) {
      const sc = Object.assign({}, s, { dia: L.db, tie: L.dt, nbB: L.nb, nbH: L.nh, nbTop: 0, nbBot: 0 });
      // strong column – weak beam: nominal Mn (φ = 1, fy) at the axial load giving the lowest Mn (§18.7.3.2)
      if (opt.scwb && req) {
        const mnz = Math.min(DS.aciPM(sc, fc, fy, 'z', PuMin).Mn, DS.aciPM(sc, fc, fy, 'z', PuMax).Mn), mny = Math.min(DS.aciPM(sc, fc, fy, 'y', PuMin).Mn, DS.aciPM(sc, fc, fy, 'y', PuMax).Mn);
        if (mnz < (req.z || 0) || mny < (req.y || 0)) { why.add('strong column – weak beam'); continue; }
      }
      const hp = AD.columnHoops(sc, L, fc, fy, PuMax, opt);
      if (hp.s < opt.sMin) { why.add('hoops: Ash needs s < ' + opt.sMin + ' mm'); continue; }
      let fin = Object.assign({}, sc, { legsX: hp.legsX, legsY: hp.legsY, sTie: hp.s, confModel: s.confModel });
      let c = DS.columnCheck(fin, fc, fy, Dq);
      if (c.g.r > 1) { why.add('P–M–M'); continue; }
      // shear (capacity design Ve): reduce the spacing if needed
      let sp = hp.s; while (c.rv > 1 && sp - opt.sStep >= opt.sMin) { sp -= opt.sStep; fin = Object.assign({}, fin, { sTie: sp }); c = DS.columnCheck(fin, fc, fy, Dq); }
      if (c.rv > 1) { why.add('shear Ve'); continue; }
      const full = DS.columnCheck(fin, fc, fy, D);   // all demand points
      if (!full.ok) { why.add('full check: ' + full.fl.join(', ') + (full.g.r > 1 ? ' P–M–M ' + full.g.r.toFixed(2) : '')); continue; }
      return { sec: fin, check: full, layout: L, hoops: hp, label: `${L.n}D${L.db} D${L.dt}-${fin.sTie} (${hp.legsX}×${hp.legsY} legs)` };
    }
    return { fail: 'no layout passes (' + [...why].join(', ') + ') — enlarge the column or raise the ρ limit' };
  };

  // ======================= STEEL (AISC 360-16 + AISC 341-16) =======================
  // Ry (AISC 341-16 Table A3.1) from the material: field Ry, else 1.5 for fy ≤ 250 MPa (A36-like) and 1.1 above (A992 / A572 Gr. 50)
  AD.Ry = (mt) => +mt.Ry || ((+mt.fy || 250) <= 250 ? 1.5 : 1.1);
  // width-to-thickness limits of AISC 341-16 Table D1.1 (highly ductile for SMF / SCBF, moderately ductile for IMF / OCBF)
  AD.ductility = (g, Fy, E, Ry, kind, Pu, level) => {
    const k = Math.sqrt(E / (Ry * Fy)), hd = level !== 'md', out = { ok: true, msg: [] };
    if (g.type === 'I') {
      const lf = (hd ? 0.32 : 0.40) * k; if (g.lamF > lf) { out.ok = false; out.msg.push(`bf/2tf ${g.lamF.toFixed(1)} > ${lf.toFixed(1)}`); }
      let lw;
      if (kind === 'Brace') lw = 1.57 * k;
      else { const Ca = Pu * 1e3 / (0.9 * (hd ? Ry : 1) * Fy * g.A);
        lw = hd ? (Ca <= 0.114 ? 2.57 * k * (1 - 1.04 * Ca) : Math.max(1.57 * k, 0.88 * k * (2.68 - Ca))) : (Ca <= 0.114 ? 3.96 * k * (1 - 3.04 * Ca) : Math.max(1.57 * k, 1.29 * k * (2.12 - Ca))); }
      if (g.lamW > lw) { out.ok = false; out.msg.push(`h/tw ${g.lamW.toFixed(1)} > ${lw.toFixed(1)}`); }
    } else if (g.type === 'Box') {
      const l = (kind === 'Brace' ? (hd ? 0.65 : 0.76) : (hd ? 0.65 : 1.18)) * k, lam = Math.max(g.lamF, g.lamW); if (lam > l) { out.ok = false; out.msg.push(`b/t ${lam.toFixed(1)} > ${l.toFixed(1)}`); }
    } else if (g.type === 'Pipe') {
      const l = (kind === 'Brace' ? (hd ? 0.053 : 0.062) : (hd ? 0.053 : 0.077)) * E / (Ry * Fy); if (g.lamF > l) { out.ok = false; out.msg.push(`D/t ${g.lamF.toFixed(1)} > ${l.toFixed(1)}`); }
    }
    return out;
  };
  // dem: OS.Design.steelDemand; L member length (mm); req: required Zc(Fy − Pu/Ag) for strong column – weak beam (N·mm), optional
  AD.steel = (s, mt, kind, dem, L, opt, req) => {
    opt = Object.assign({}, AD.defaults, opt); const DS = OS.Design, Fy = +mt.fy || 250, E = +mt.E || 200000, Ry = AD.Ry(mt);
    const profs = ((OS.DB && OS.DB.profiles) || []).slice().sort((a, c) => a.kgm - c.kgm), why = new Set();
    const level = (AD.steelDuct[AD.steelLevel(opt)] || {})[kind] || null;
    const PuMax = Math.max(0, ...dem.map(d => Math.max(0, ...d.N.map(v => -v))));
    for (const p of profs) {
      const sc = Object.assign({}, s, { shape: 'ISteel', d: p.d, bf: p.bf, tw: p.tw, tf: p.tf }), g = DS.steelGeo(sc);
      const st = DS.steelStrength(g, Fy, E, L, kind === 'Beam' && opt.beamLbBraced ? 0 : L), w = DS.steelRatio(st, dem);
      if (+s.minIx > 0 && g.Ix < +s.minIx) { why.add('stiffness (drift: Ix ≥ ' + Math.round(s.minIx / 1e6) + '×10⁶ mm⁴)'); continue; }   // set by the design optimizer (H4)
      if (!(w.r <= 1)) { why.add('strength'); continue; }
      if (kind === 'Brace' && st.sl > 200) { why.add('KL/r > 200'); continue; }   // AISC 341-16 F2.5a
      if (level) { const du = AD.ductility(g, Fy, E, Ry, kind, PuMax, level); if (!du.ok) { why.add('AISC 341 width-thickness'); continue; } }
      if (req && kind === 'Column') { const Mpc = g.Zx * (Fy - PuMax * 1e3 / g.A); if (Mpc < req) { why.add('strong column – weak beam'); continue; } }
      return { sec: sc, profile: p.name, check: w, st, Ry, label: p.name, Mpb: 1.1 * Ry * Fy * g.Zx };
    }
    return { fail: 'no profile of the database passes (' + [...why].join(', ') + ')' };
  };

  // ======================= whole model =======================
  const P = (m, id) => { const n = OS.nodeById(m, id); return [n.x, n.y, n.z]; };
  const dirOf = (m, f) => { const a = P(m, f.i), b = P(m, f.j), dx = Math.abs(b[0] - a[0]), dy = Math.abs(b[1] - a[1]); return dx >= dy ? 'X' : 'Y'; };
  // which column bending axis resists beams running in global X / Y: 'z' (M3, depth h along local 2) when local 2 ∥ that direction
  const colAxis = (m, f, dir) => { const ax = OS.frameAxes(P(m, f.i), P(m, f.j), f.kind, f.angle), y = ax.y; return Math.abs(dir === 'X' ? y[0] : y[1]) > 0.7 ? 'z' : 'y'; };

  // story level of a member (lower end elevation, m) for grouping
  const levelOf = (m, f) => Math.min(OS.nodeById(m, f.i).z, OS.nodeById(m, f.j).z).toFixed(2);
  AD.run = (R, opt) => {
    opt = Object.assign({ group: 'story' }, AD.defaults, opt);
    const m = OS.App.M, DS = OS.Design, { sets, src } = DS.loadSets(R), n = R.nst || 3, gfac = DS.gravitySets(R), pdelta = !!(m.settings || {}).pdelta;
    const objs = DS.byObject(R), only = opt.only ? new Set(opt.only) : null, out = [], beamRes = {};
    const frameOf = id => m.frames.find(x => x.id === id);
    // members of one kind, grouped: 'member' (each alone), 'story' (same section, same kind, same level), 'section' (same section and kind)
    const groups = (pred) => { const g = new Map();
      objs.forEach((els, fid) => { const f = frameOf(fid), s = f && m.frameSections.find(x => x.name === f.sec); if (!f || !s || !pred(f, s) || (only && !only.has(fid))) return;
        const key = opt.group === 'member' ? fid : opt.group === 'section' ? f.kind + '|' + s.name : f.kind + '|' + s.name + '|' + levelOf(m, f);
        if (!g.has(key)) g.set(key, { s, list: [] }); g.get(key).list.push({ fid, f, els }); });
      return [...g.values()]; };
    const push = (gr, kind, mat, r, ratio, gov) => gr.list.forEach(x => out.push({ fid: x.fid, kind, mat, from: gr.s.name, res: r, ratio, gov, group: gr.list.length }));
    // 1) beams
    groups((f, s) => f.kind === 'Beam' && (s.shape === 'RectRC' || !!DS.steelGeo(s))).forEach(gr => {
      const s = gr.s;
      if (s.shape === 'RectRC') {
        const fc = +matOf(m, s.mat).fc || 30, fy = +matOf(m, s.rebarMat).fy || 420;
        const dms = gr.list.map(x => DS.beamDemand(R, x.els, x.fid, sets, n, gfac)), short = dms.reduce((a, d) => (d.info.L - 0.5 * (d.info.hcI + d.info.hcJ) < a.info.L - 0.5 * (a.info.hcI + a.info.hcJ) ? d : a), dms[0]);
        const env = { Mpos: Math.max(...dms.map(d => d.mp.v)), Mneg: Math.min(...dms.map(d => d.mn.v)), Vu: Math.max(...dms.map(d => d.vu.v)), Tu: Math.max(...dms.map(d => d.tu.v)), Vg: Math.max(...dms.map(d => d.Vg)) };
        const r = AD.beam(s, fc, fy, env, short.info, opt); r.env = env;
        gr.list.forEach(x => { beamRes[x.fid] = r; }); push(gr, 'Beam', 'RC', r, r.check ? r.check.gov[1] : null, r.check ? r.check.gov[0] : '');
      } else {
        const L = Math.max(...gr.list.map(x => x.els.reduce((a, e) => a + (+e.L || 0), 0))) * 1000, dem = [].concat(...gr.list.map(x => DS.steelDemand(x.els, sets, n)));
        const r = AD.steel(s, matOf(m, s.mat), 'Beam', dem, L, opt);
        gr.list.forEach(x => { beamRes[x.fid] = r; }); push(gr, 'Beam', 'Steel', r, r.check ? r.check.r : null, r.check ? r.check.eq : '');
      }
    });
    // 2) strong column – weak beam demand per column end joint and direction, from the designed beams
    const beamsAt = (nid) => m.frames.filter(f => f.kind === 'Beam' && (f.i === nid || f.j === nid) && beamRes[f.id] && beamRes[f.id].sec);
    const colsAt = (nid) => m.frames.filter(f => f.kind === 'Column' && (f.i === nid || f.j === nid));
    const sumMb = (nid, dir, steel) => {   // ΣMnb for sway in the worse sense: one beam end hogging (top steel), the other sagging
      const bs = beamsAt(nid).filter(f => dirOf(m, f) === dir); if (!bs.length) return 0;
      if (steel) return bs.reduce((a, f) => a + beamRes[f.id].Mpb, 0) / 1e6;   // kNm, 1.1·Ry·Fy·Zb (Muv not included)
      const v = bs.map(f => beamRes[f.id].Mn); if (v.length === 1) return Math.max(v[0].pos, v[0].neg);
      return Math.max(v[0].neg + v[1].pos, v[0].pos + v[1].neg) + v.slice(2).reduce((a, x) => a + Math.max(x.pos, x.neg), 0);
    };
    const reqCol = (f, steel) => {   // required nominal column moment per axis (kNm), shared equally by the columns at the joint
      const req = { z: 0, y: 0 }, notes = [];
      [f.i, f.j].forEach(nid => { const cs = colsAt(nid); if (cs.length < 2) { if (cs.length === 1 && beamsAt(nid).length) notes.push('top joint (no column above) not checked'); return; }
        ['X', 'Y'].forEach(dir => { const mb = sumMb(nid, dir, steel); if (!mb) return; const ax = colAxis(m, f, dir), need = (steel ? 1.0 : 1.2) * mb / cs.length; req[ax] = Math.max(req[ax], need); }); });
      return { req, notes };
    };
    // 3) columns
    groups((f, s) => f.kind === 'Column' && (s.shape === 'RectRC' || !!DS.steelGeo(s))).forEach(gr => {
      const s = gr.s, doScwb = opt.scwb && (s.shape === 'RectRC' ? AD.rcLevel(opt) === 'SMF' : AD.steelLevel(opt) === 'SMF'), rqs = gr.list.map(x => doScwb ? reqCol(x.f, s.shape !== 'RectRC') : { req: { z: 0, y: 0 }, notes: [] });
      const req = { z: Math.max(...rqs.map(q => q.req.z)), y: Math.max(...rqs.map(q => q.req.y)) }, notes = [...new Set([].concat(...rqs.map(q => q.notes)))];
      if (s.shape === 'RectRC') {
        const fc = +matOf(m, s.mat).fc || 30, fy = +matOf(m, s.rebarMat).fy || 420, Ds = gr.list.map(x => DS.columnDemand(m, s, x.els, sets, n, x.fid, pdelta));
        const D = Object.assign({}, Ds[0], { pts: [].concat(...Ds.map(d => d.pts)), vmax: Math.max(...Ds.map(d => d.vmax)), lu: Math.min(...Ds.map(d => d.lu)), sl3: Math.max(...Ds.map(d => d.sl3)), sl2: Math.max(...Ds.map(d => d.sl2)) });
        const r = AD.column(s, fc, fy, D, opt.scwb ? req : null, opt); r.notes = notes; r.req = req;
        push(gr, 'Column', 'RC', r, r.check ? r.check.rMax : null, r.check ? (r.check.g.r >= r.check.rv ? 'P–M–M' : 'shear') : '');
      } else {
        const L = Math.max(...gr.list.map(x => x.els.reduce((a, e) => a + (+e.L || 0), 0))) * 1000, dem = [].concat(...gr.list.map(x => DS.steelDemand(x.els, sets, n)));
        const r = AD.steel(s, matOf(m, s.mat), 'Column', dem, L, opt, opt.scwb && AD.steelLevel(opt) === 'SMF' ? Math.max(req.z, req.y) * 1e6 : 0); r.notes = notes;
        push(gr, 'Column', 'Steel', r, r.check ? r.check.r : null, r.check ? r.check.eq : '');
      }
    });
    // 4) steel braces (SCBF limits for a special system)
    groups((f, s) => (f.kind === 'Brace' || f.kind === 'Other') && s.shape === 'ISteel').forEach(gr => {
      const s = gr.s, L = Math.max(...gr.list.map(x => x.els.reduce((a, e) => a + (+e.L || 0), 0))) * 1000, dem = [].concat(...gr.list.map(x => DS.steelDemand(x.els, sets, n)));
      const sl = AD.steelLevel(opt), r = AD.steel(s, matOf(m, s.mat), 'Brace', dem, L, Object.assign({}, opt, { steel: sl === 'SMF' ? 'SCBF' : sl }));
      if (sl === 'EBF' || sl === 'BRBF') r.notes = [sl === 'EBF' ? 'EBF: links (AISC 341 §F3.5b) not designed — AISC 360 strength only' : 'BRBF: buckling-restrained braces are proprietary — strength check only'];
      push(gr, 'Brace', 'Steel', r, r.check ? r.check.r : null, r.check ? r.check.eq : '');
    });
    return { items: out, src };
  };

  // name of a designed section: base geometry + design label (one section per distinct design)
  const baseName = (s) => `${Math.round(s.b)}x${Math.round(s.h)}`;
  AD.sectionName = (it) => it.mat === 'RC' ? `${it.kind === 'Beam' ? 'B' : 'K'}${baseName(it.res.sec)} ${it.res.label}` : it.res.label;

  // nl: { rc: 'keep' | 'Fiber' | 'Hinge', steel: 'keep' | 'Fiber', steelModel: 'keep' | 'Steel02' | 'Steel4' | 'UVCuniaxial' }
  AD.apply = (run, nl) => {
    nl = Object.assign({ rc: 'keep', steel: 'keep', steelModel: 'keep' }, nl);
    const App = OS.App, m = App.M; App.snapshot && App.snapshot();
    let nSec = 0, nFr = 0, nChanged = 0;
    const matFor = (mat) => {   // steel fiber material with another model: a copy named <mat>-<model>
      if (nl.steelModel === 'keep') return mat; const src = matOf(m, mat); if (!src.name || src.model === nl.steelModel) return mat;
      const name = `${mat}-${nl.steelModel}`; if (!m.materials.some(x => x.name === name)) {
        const c = Object.assign({}, src, { name, model: nl.steelModel });
        (OS.Mat.schema[nl.steelModel] || []).forEach(([k, , d]) => { if (c[k] === undefined) c[k] = d; });
        if (nl.steelModel === 'UVCuniaxial') { c.fy = src.fy; c.uvcPreset = '(own values)'; }   // keep fy; the other UVC values stay at the A992 defaults — choose a calibrated steel in Define › Materials
        m.materials.push(c);
      } return name; };
    run.items.forEach(it => {
      if (!it.res.sec) return;
      const name = AD.sectionName(it); let sec = m.frameSections.find(x => x.name === name);
      if (!sec) {
        sec = Object.assign(OS.clone ? OS.clone(it.res.sec) : JSON.parse(JSON.stringify(it.res.sec)), { name, designed: { by: it.mat === 'RC' ? 'ACI 318-19' : 'AISC 360-16 / 341-16', from: it.from, label: it.res.label } });
        if (it.mat === 'RC' && nl.rc === 'Fiber') Object.assign(sec, { behavior: 'Fiber', confModel: 'Mander (from ties)' });
        if (it.mat === 'RC' && nl.rc === 'Hinge') Object.assign(sec, { behavior: 'Hinge', hingeSrc: 'Automatic IMK from this section', hingeEnds: 'both' });
        if (it.mat === 'Steel' && nl.steel === 'Fiber') Object.assign(sec, { behavior: 'Fiber', mat: matFor(sec.mat) });
        m.frameSections.push(sec); nSec++;
      }
      if (+it.res.sec.minIx > (+sec.minIx || 0)) sec.minIx = +it.res.sec.minIx;   // optimizer flags (H4) survive a reused section
      if (it.res.sec.optGrown) sec.optGrown = true;
      const f = m.frames.find(x => x.id === it.fid); if (f) { if (f.sec !== name) nChanged++; f.sec = name; nFr++; }
    });
    App.refreshAll && App.refreshAll();
    return { nSec, nFr, nChanged };
  };

  // ======================= dialog =======================
  AD.dialog = () => {
    const h = OS.h, D = OS.Dlg, App = OS.App, R = App.R;
    if (!R || !R.cases) return D.open('Auto-design (ACI 318-19 / AISC 360-16)', h('div', { class: 'note' }, 'Run the analysis first (linear cases and the design load combinations). The design uses the forces of the chosen combinations, like Design › Concrete / Steel Frame Design.'));
    const sy0 = OS.ComboGen && (App.M.settings || {}).seismic ? OS.ComboGen.system(App.M.settings.seismic.system) : null, r0 = (sy0 && sy0[7]) || {};
    const st = { group: 'story', rc: r0.rc || 'SMF', steelSys: r0.steel || 'SMF', sysName: sy0 ? sy0[1] : '', scwb: true, rhoMaxCol: 0.04, scope: App.sel && App.sel.size ? 'sel' : 'all', rcModel: 'Fiber', steel: 'keep', steelModel: 'keep', bars: AD.defaults.bars.join(' ') };
    const box = h('div', {}), info = h('div', { class: 'small muted' });
    let run = null;
    const sel = (opts, v, fn) => h('select', { onchange: (e) => fn(e.target.value) }, ...opts.map(([k, t]) => h('option', { value: k, selected: String(k) === String(v) }, t)));
    const lab = (t, el) => h('label', { style: { display: 'inline-flex', gap: '4px', alignItems: 'center', marginRight: '12px' } }, t, el);
    const go = () => {
      const opt = { group: st.group, rc: st.rc, steel: st.steelSys, scwb: st.scwb, rhoMaxCol: +st.rhoMaxCol, bars: st.bars.split(/[\s,]+/).map(Number).filter(x => x > 0) };
      if (st.scope === 'sel') opt.only = [...(App.sel || [])].map(k => String(k).replace(/^f:/, ''));
      info.textContent = 'Designing …';
      setTimeout(() => {
        const t0 = Date.now(); run = AD.run(R, opt); box.innerHTML = '';
        const tb = h('table', { class: 't', style: { fontSize: '11.5px' } }, h('tr', {}, ...['Member', 'Type', 'Present section', 'Design', 'D/C', 'Governing', 'Remarks'].map(t => h('th', {}, t))));
        run.items.forEach(it => tb.append(h('tr', { style: { background: it.res.fail ? '#fde8e8' : '' } }, h('td', {}, it.fid), h('td', {}, it.mat + ' ' + it.kind), h('td', {}, it.from),
          h('td', {}, it.res.fail ? 'NOT FOUND' : AD.sectionName(it)), h('td', {}, it.ratio == null ? '' : it.ratio.toFixed(3)), h('td', {}, it.gov || ''),
          h('td', {}, it.res.fail || (it.res.notes || []).join('; ')))));
        box.append(tb);
        const nf = run.items.filter(it => it.res.fail).length, nd = new Set(run.items.filter(it => it.res.sec).map(AD.sectionName)).size;
        info.textContent = `${run.items.length} members designed in ${((Date.now() - t0) / 1000).toFixed(1)} s · ${nd} distinct sections · ${nf} without a solution · forces from the ${run.src === 'combos' ? 'chosen combinations' : 'linear cases'}`;
      }, 20);
    };
    const bar = h('div', { class: 'btns', style: { flexWrap: 'wrap', alignItems: 'center' } },
      lab('RC rules', sel([['SMF', 'SMF / SRPMK (ACI §18.6–18.7)'], ['IMF', 'IMF / SRPMM (ACI §18.4)'], ['OMF', 'OMF / SRPMB (ACI §18.3)']], st.rc, v => { st.rc = v; })),
      lab('Steel system', sel([['SMF', 'SMF / SRPMK'], ['IMF', 'IMF / SRPMM'], ['OMF', 'OMF / SRPMB'], ['SCBF', 'SCBF / SRBKK'], ['OCBF', 'OCBF / SRBKB'], ['EBF', 'EBF / SRBE (links not designed)'], ['BRBF', 'BRBF (braces not designed)'], ['none', 'non-seismic (AISC 360 only)']], st.steelSys, v => { st.steelSys = v; })),
      lab('Strong column – weak beam', sel([[true, 'yes'], [false, 'no']], st.scwb, v => { st.scwb = v === 'true'; })),
      lab('ρ max columns', sel([[0.03, '3 %'], [0.04, '4 %'], [0.06, '6 % (ACI limit)']], st.rhoMaxCol, v => { st.rhoMaxCol = v; })),
      lab('Bar sizes (mm)', h('input', { value: st.bars, style: { width: '140px' }, oninput: e => { st.bars = e.target.value; } })),
      lab('Members', sel([['all', 'all frames'], ['sel', 'selected frames']], st.scope, v => { st.scope = v; })),
      lab('One design per', sel([['story', 'section and story'], ['section', 'section (whole building)'], ['member', 'member']], st.group, v => { st.group = v; })),
      h('button', { class: 'btn pri', id: 'adGo', onclick: go }, 'Design'));
    const bar2 = h('div', { class: 'btns', style: { flexWrap: 'wrap', alignItems: 'center', marginTop: '6px' } },
      lab('RC members after Apply', sel([['keep', 'keep the present behavior'], ['Fiber', 'Fiber + Mander confinement from the designed hoops'], ['Hinge', 'Lumped IMK hinges (automatic from the section)']], st.rcModel, v => { st.rcModel = v; })),
      lab('Steel members', sel([['keep', 'keep the present behavior'], ['Fiber', 'Fiber section']], st.steel, v => { st.steel = v; })),
      lab('Steel fiber material', sel([['keep', 'present material'], ['Steel02', 'Steel02'], ['Steel4', 'Steel4'], ['UVCuniaxial', 'UVCuniaxial']], st.steelModel, v => { st.steelModel = v; })));
    D.open('Auto-design (ACI 318-19 / AISC 360-16 + 341-16) → nonlinear model', h('div', {}, bar, bar2, info, h('div', { style: { maxHeight: '52vh', overflow: 'auto', marginTop: '6px' } }, box),
      st.sysName ? h('div', { class: 'small muted' }, 'Defaults from Define › Seismic Design Data: ' + st.sysName) : h('div', { class: 'small muted' }, 'No structural system set (Define › Seismic Design Data): special moment frame rules by default.'),
      h('div', { class: 'note' }, 'System rules — RC SMF: as below; IMF (§18.4): Mn⁺ ≥ ⅓Mn⁻, shear from Mn at fy (Vc counted), beam hoops s ≤ min(d/4, 8db, 24dt, 300) in 2h, column hoops so ≤ min(8db, 24dt, c/2, 300), no Ash and no strong column – weak beam; OMF (§18.3): analysis shear, stirrups s ≤ d/2, ties s ≤ min(16db, 48dt, least dimension). Steel width-to-thickness (AISC 341-16 Table D1.1): SMF and SCBF beams / columns / braces highly ductile, IMF moderately ductile, OCBF braces moderately ductile, OMF / EBF / BRBF AISC 360 only; strong column – weak beam for SMF only. '),
      h('div', { class: 'note' }, 'RC beams: top / bottom bars in up to two layers and hoops (ACI 318-19 §9.5, §9.6, §18.6: As,min both faces, Mn⁺ ≥ ½Mn⁻, ρ ≤ 0.025, εt ≥ 0.005, capacity shear Ve, hoops s ≤ min(d/4, 6db, 150) over the whole beam). ' +
        'RC columns: bars from P–M–M (strain compatibility, sum of the uniaxial ratios), ΣMnc ≥ 1.2ΣMnb with the designed beams (joints with a column above; slab bars not included — add them yourself), hoops from Ash (Table 18.7.5.4) and §18.7.5.2–3, capacity shear Ve. ' +
        'Steel: lightest profile of Define › Section database that passes AISC 360-16 H1 / G2 (beams braced by the slab: Lb = 0 for LTB), AISC 341-16 Table D1.1 width-to-thickness limits and, for SMF columns, ΣZc(Fy − Pu/Ag) ≥ Σ1.1RyFyZb (Muv not included; Ry from the material, else 1.5 for fy ≤ 250 MPa and 1.1 above). ' +
        'Response-spectrum cases must already be reduced (scale = g·Ie/R in the load case). Not designed: joint shear §18.8, panel zones, connections, beam bar cut-offs, skin reinforcement. Apply creates one section per distinct design (undo with Ctrl+Z). The forces depend on the stiffness: run the analysis again after Apply and redesign until nothing changes.')),
      [h('button', { class: 'btn', onclick: () => D.close() }, 'Close'),
        h('button', { class: 'btn pri', onclick: () => { if (!run) return OS.say ? OS.say('Press Design first.') : null; const r = AD.apply(run, { rc: st.rcModel, steel: st.steel, steelModel: st.steelModel }); D.close(); App.toast && App.toast(`${r.nSec} new sections, ${r.nFr} members assigned (${r.nChanged} changed). Run the analysis again and redesign.`); } }, 'Apply to model')], '1150px');
  };
})(typeof window !== 'undefined' ? window : globalThis);
