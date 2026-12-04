/* OpenSees Studio — converts the drawing model into an analysis model
   (meshing, frame splitting, releases, springs, diaphragms, loads, mass). */
(function (G) {
  const OS = G.OS = G.OS || {};
  const TOL = 1e-4;
  const V = {
    sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
    add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
    mul: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
    dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
    len: (a) => Math.hypot(a[0], a[1], a[2]),
    norm: (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
  };
  OS.V = V;

  // OpenSees local axes for a frame; returns {x,y,z,vecxz}
  OS.frameAxes = (pi, pj, kind, angleDeg) => {
    const x = V.norm(V.sub(pj, pi));
    let v;
    if (Math.abs(x[2]) > 0.999) v = [1, 0, 0];           // vertical member
    else v = V.norm(V.cross(x, [0, 0, 1]));              // makes local y point up for beams
    const th = (angleDeg || 0) * Math.PI / 180;
    if (th) { const c = Math.cos(th), s = Math.sin(th); v = V.add(V.add(V.mul(v, c), V.mul(V.cross(x, v), s)), V.mul(x, V.dot(x, v) * (1 - c))); }
    const z = V.norm(V.sub(v, V.mul(x, V.dot(v, x))));
    const y = V.cross(z, x);
    return { x, y, z, vecxz: z };
  };

  // semi-rigid steel connection (F1): rotational spring about the beam's major axis at the beam end, M–θ curve from
  //   power model (Kishi & Chen 1990): M = Rki·θ / (1 + (θ/θ0)^n)^(1/n), θ0 = Mu/Rki;
  //   Richard–Abbott (1975): M = (Rki − Rkp)·θ / (1 + |(Rki − Rkp)·θ/M0|^n)^(1/n) + Rkp·θ;
  //   or three user points. The curve is sampled at 3 points (0.5θ0, 2θ0, 6θ0 for the models) into a Hysteretic material without
  //   pinching or damage (program fit: the unloading is elastic at Rki-like stiffness, as for bilinear-kinematic models).
  OS.semiRigid = {
    power: (th, Rki, Mu, n) => { const t0 = Mu / Rki; return Rki * th / Math.pow(1 + Math.pow(Math.abs(th) / t0, n), 1 / n); },
    ra: (th, Rki, Rkp, M0, n) => (Rki - Rkp) * th / Math.pow(1 + Math.pow(Math.abs((Rki - Rkp) * th / M0), n), 1 / n) + Rkp * th,
    points(sec) {
      const Rki = +sec.srK, n = +(sec.srN || 1.5), Mu = +sec.srMu, Rkp = +(sec.srKp || 0), model = sec.srModel || 'power';
      if (model === 'points') { const p = OS.parsePairs ? OS.parsePairs(sec.srPts || '', 2) : []; return p.length >= 3 ? p.slice(0, 3).map(q => [+q[0], +q[1]]) : null; }
      if (!(Rki > 0 && Mu > 0)) return null;
      const t0 = Mu / Rki, f = model === 'richard-abbott' ? (t => OS.semiRigid.ra(t, Rki, Rkp, Mu, n)) : (t => OS.semiRigid.power(t, Rki, Mu, n));
      return [0.5, 2, 6].map(k => [k * t0, f(k * t0)]);
    },
  };
  // ---------- composite sections (F3): CFT (Box / Pipe filled with concrete) and SRC (RectRC with an encased steel I) ----------
  // Elastic stiffness per AISC 360-16 §I2: filled EIeff = EsIs + EsIsr + C3·EcIc, C3 = 0.45 + 3(As + Asr)/Ag ≤ 0.9 (Eq. I2-13 / I2-14);
  // encased EIeff = EsIs + 0.5EsIsr + C1·EcIc, C1 = 0.25 + 3(As + Asr)/Ag ≤ 0.7 (Eq. I2-6 / I2-7); EA = EsAs + EsAsr + EcAc.
  OS.Composite = {
    kind: (s) => ((s.shape === 'Box' || s.shape === 'Pipe') && s.fillMat) ? 'CFT' : (s.shape === 'RectRC' && s.encI) ? 'SRC' : null,
    props(M, s) {
      const k = OS.Composite.kind(s); if (!k) return null; const mm = 1e-3, sp = OS.secProps(s);
      if (k === 'CFT') {
        const st = OS.matByName(M, s.mat) || {}, cm = OS.matByName(M, s.fillMat) || {}, Es = +st.E || 200000, Ec = +cm.E || 4700 * Math.sqrt(+cm.fc || 30);
        let Ac, Ic3, Ic2, Ag;
        if (s.shape === 'Box') { const bi = (s.b - 2 * s.t) * mm, di = (s.d - 2 * s.t) * mm; Ac = bi * di; Ic3 = bi * di ** 3 / 12; Ic2 = di * bi ** 3 / 12; Ag = s.b * s.d * mm * mm; }
        else { const ri = (s.D / 2 - s.t) * mm; Ac = Math.PI * ri * ri; Ic3 = Ic2 = Math.PI * ri ** 4 / 4; Ag = Math.PI * (s.D * mm / 2) ** 2; }
        const As = sp.A, C3 = Math.min(0.9, 0.45 + 3 * As / Ag);
        return { kind: k, Es, Ec, As, Ac, Asr: 0, Ag, C: C3, EA: Es * As + Ec * Ac, EI3: Es * sp.I3 + C3 * Ec * Ic3, EI2: Es * sp.I2 + C3 * Ec * Ic2, gs: +st.gamma || 78.5, gc: +cm.gamma || 24, Ebase: Es, Abase: sp.A };
      }
      const I = (M.frameSections || []).find(x => x.name === s.encI); if (!I || I.shape !== 'ISteel') return null;
      const ip = OS.secProps(I), st = OS.matByName(M, I.mat) || {}, cm = OS.matByName(M, s.mat) || {}, Es = +st.E || 200000, Ec = +cm.E || 4700 * Math.sqrt(+cm.fc || 30);
      const bars = OS.rebarBars(s), Asr = bars.reduce((a, q) => a + q[2], 0) * mm * mm, Isr3 = bars.reduce((a, q) => a + q[2] * (q[0] * mm) ** 2, 0) * mm * mm, Isr2 = bars.reduce((a, q) => a + q[2] * (q[1] * mm) ** 2, 0) * mm * mm;
      const Ag = sp.A, Ac = Ag - ip.A - Asr, Ic3 = sp.I3 - ip.I3 - Isr3, Ic2 = sp.I2 - ip.I2 - Isr2, C1 = Math.min(0.7, 0.25 + 3 * (ip.A + Asr) / Ag);
      return { kind: k, Es, Ec, As: ip.A, Ac, Asr, Ag, C: C1, EA: Es * ip.A + Es * Asr + Ec * Ac, EI3: Es * ip.I3 + 0.5 * Es * Isr3 + C1 * Ec * Ic3, EI2: Es * ip.I2 + 0.5 * Es * Isr2 + C1 * Ec * Ic2,
        gs: +st.gamma || 78.5, gc: +cm.gamma || 24, Ebase: Ec, Abase: Ag, I, ist: st };
    },
  };
  // ---------- composite steel beam with a concrete slab (F4) ----------
  // AISC 360-16 §I3.1a effective width: each side the least of span/8, half the distance to the next beam, distance to the slab edge
  // (here beff = min(L/4, beam spacing) for an interior beam, or the value given). §I8.2a stud strength Qn = 0.5·Asa·√(f′c·Ec) ≤ Rg·Rp·Asa·Fu.
  // §I3.2a positive plastic moment with C = min(As·Fy, 0.85f′c·beff·tc, ΣQn); §I3.2b negative moment = steel + slab rebar (plastic).
  // Elastic: transformed Itr (cracked concrete below the elastic neutral axis ignored) and the lower bound Ilb of AISC 360 Commentary §I3.2
  // (Ilb = Is + As(YENA − d3)² + (ΣQn/Fy)(2d3 + d1 − YENA)², verify against the Commentary). Concrete in the ribs of a deck is ignored.
  OS.CompBeam = {
    on: (s) => s.shape === 'ISteel' && s.compSlab === 'ya' && !!s.slabMat && +s.compTc > 0,
    beff(M, s) {
      if (+s.compBeff > 0) return +s.compBeff;
      const L = OS.hingeDefaults(M, s).L * 1000, sp = +s.compSpacing || 0; return Math.round(sp > 0 ? Math.min(L / 4, sp) : L / 4);
    },
    // plastic moment of the steel I with a concrete (C ≥ 0, at yC) or rebar (T ≥ 0, at yC) force; steel layers yield at Fy
    plastic(sp, Fy, F, yC, pos) {
      const d = +sp.d, bf = +sp.bf, tf = +sp.tf, tw = +sp.tw, n = 400, lay = [];
      for (let i = 0; i < n; i++) { const y = -d / 2 + (i + 0.5) * d / n, w = (y > d / 2 - tf || y < -d / 2 + tf) ? bf : tw; lay.push([y, w * d / n]); }
      const As = lay.reduce((a, q) => a + q[1], 0); if (F >= As * Fy) F = As * Fy;   // whole steel yields against the slab force
      // positive: slab compression F + steel above PNA (compression) = steel below (tension); negative: rebar tension F + steel above (tension) = steel below (compression)
      let lo = -d / 2, hi = d / 2;
      for (let k = 0; k < 60; k++) { const yp = (lo + hi) / 2, above = lay.filter(q => q[0] > yp).reduce((a, q) => a + q[1], 0) * Fy, below = As * Fy - above; (F + above < below) ? (hi = yp) : (lo = yp); }
      const yp = (lo + hi) / 2, Mn = F * Math.abs(yC - yp) + lay.reduce((a, q) => a + q[1] * Fy * Math.abs(q[0] - yp), 0);
      return { Mn, yp, F };
    },
    props(M, s) {
      if (!OS.CompBeam.on(s)) return null;
      const st = OS.matByName(M, s.mat) || {}, cm = OS.matByName(M, s.slabMat) || {}, Fy = +st.fy || 250, Es = +st.E || 200000, fc = +cm.fc || 25, Ec = +cm.E || 4700 * Math.sqrt(fc);
      const sp = OS.secProps(s), As = sp.A * 1e6, Is = sp.I3 * 1e12, d = +s.d, tc = +s.compTc, hr = +s.compHr || 0, be = OS.CompBeam.beff(M, s);
      const ds = +s.compStudD || 19, Asa = Math.PI * ds * ds / 4, Fu = +s.compStudFu || 450, RgRp = +(s.compRgRp ?? 1);
      const Qn = Math.min(0.5 * Asa * Math.sqrt(fc * Ec), RgRp * Asa * Fu), nS = +s.compN || 0, SQ = nS > 0 ? nS * Qn : Infinity;
      const Cc = 0.85 * fc * be * tc, AsFy = As * Fy, C = Math.min(AsFy, Cc, SQ), a = C / (0.85 * fc * be), ytop = d / 2 + hr + tc;
      const pos = OS.CompBeam.plastic(s, Fy, C, ytop - a / 2, true), Mp = OS.CompBeam.plastic(s, Fy, 0, 0).Mn;
      const rb = OS.matByName(M, s.compRebarMat) || { fy: 420 }, Asr = +s.compAsr || 0, neg = OS.CompBeam.plastic(s, Fy, Asr * (+rb.fy || 420), d / 2 + hr + tc / 2, false);
      // transformed section (full interaction), concrete in tension cracked
      const nr = Es / Ec, yb = d / 2 + hr; let xc = tc, y0;
      { const yc0 = yb + tc / 2, Act = be * tc / nr; y0 = Act * yc0 / (As + Act); }
      if (y0 > yb) { const A2 = be / (2 * nr), B = As, Cq = -As * ytop; xc = (-B + Math.sqrt(B * B - 4 * A2 * Cq)) / (2 * A2); y0 = ytop - xc; }
      const Itr = Is + As * y0 * y0 + be * xc ** 3 / (12 * nr) + be * xc / nr * (ytop - xc / 2 - y0) ** 2;
      // lower bound (Commentary): measured from the bottom of the steel, d3 = d/2 (whole steel at the tension force), d1 = top of steel to the concrete force
      const d3 = d / 2, d1 = hr + tc - a / 2, Aq = C / Fy, YENA = (As * d3 + Aq * (2 * d3 + d1)) / (As + Aq), Ilb = Is + As * (YENA - d3) ** 2 + Aq * (2 * d3 + d1 - YENA) ** 2;
      const pick = s.compStiff || 'Ilb', Iuse = pick === 'Itr' ? Itr : pick === 'Is' ? Is : Ilb;
      return { Fy, Es, fc, Ec, beff: be, tc, hr, Qn, nS, SQ, Cc, AsFy, C, a, full: C >= Math.min(AsFy, Cc) - 1e-6, eta: C / Math.min(AsFy, Cc),
        MnPos: pos.Mn * 1e-6, ypPos: pos.yp, Mp: Mp * 1e-6, MnNeg: neg.Mn * 1e-6, Asr, Is, Itr, Ilb, Iuse, pick, ytop, yb };
    },
  };
  // ---------- local buckling of steel plates in fiber sections (F5) ----------
  // Elastic plate buckling σcr = k·π²E/(12(1 − ν²))·(t/b)² (k = 0.43 outstanding flange, 4.0 plate supported on both edges, Timoshenko & Gere).
  // Program model (verify against tests for the shape used): compression envelope peaks at min(Fy, σcr), holds to the onset strain
  // εlb = max(εy, σcr/E), then drops linearly to res·peak at drop·εlb (defaults res 0.2, drop 4); tension keeps the steel hardening.
  OS.LocalBuckle = {
    plates(s) {   // [{part, b, t, k}] in mm
      if (s.shape === 'ISteel') return [{ part: 'flange', b: s.bf / 2, t: +s.tf, k: 0.43 }, { part: 'web', b: s.d - 2 * s.tf, t: +s.tw, k: 4.0 }];
      if (s.shape === 'Box') return [{ part: 'flange', b: s.b - 2 * s.t, t: +s.t, k: 4.0 }, { part: 'web', b: s.d - 2 * s.t, t: +s.t, k: 4.0 }];
      return [];
    },
    env(st, pl, s) {
      const E = +st.E || 200000, Fy = +st.fy || 250, nu = +(st.nu ?? 0.3), bh = +(st.b ?? 0.01), ey = Fy / E;
      const scr = pl.k * Math.PI ** 2 * E / (12 * (1 - nu * nu)) * (pl.t / pl.b) ** 2, peak = Math.min(Fy, scr), ep = peak / E;
      const elb = Math.max(ep * 1.01, scr / E), res = +(s.lbRes ?? 0.2), drop = Math.max(1.5, +(s.lbDrop ?? 4));
      const e2 = 0.05, f2 = Fy * (1 + bh * (e2 / ey - 1));
      return { part: pl.part, slender: +(pl.b / pl.t).toFixed(2), scr, peak, ep, elb, eres: drop * elb, res, ey, Fy,
        args: [Fy, ey, f2, e2, f2, 0.2, -peak, -ep, -peak, -elb, -res * peak, -drop * elb, 1, 1, 0, 0, 0] };
    },
  };
  // gusset plate at the end of a buckling brace (F6, after Hsiao, Lehman & Roeder 2012): out-of-plane rotational spring about the brace
  // local y (the brace buckles out of the frame plane), all other DOFs rigid. Whitmore width Ww = W + 2·Lw·tan30°; plate bending:
  // Kθ = E·(Ww·tp³/12)/Lavg, Mp = Ww·tp²·Fy/4 (rectangular plate), Steel01 with 1 % hardening (program default).
  OS.gusset = (sec, st) => {
    const tp = +sec.gusTp, Lw = +sec.gusLw || 0, W = +sec.gusW || +(sec.D || sec.b || sec.bf || 150), La = +sec.gusLavg || 0;
    if (!(tp > 0 && La > 0)) return null;
    const E = +st.E || 200000, Fy = +(sec.gusFy || st.fy || 250), Ww = W + 2 * Lw * Math.tan(Math.PI / 6);
    const K = E * (Ww * tp ** 3 / 12) / La * 1e-6, Mp = Ww * tp * tp * Fy / 4 * 1e-6;   // kNm/rad, kNm
    return { tp, Lw, W, Ww, La, Fy, K, Mp };
  };
  // ---------- EBF shear link (F7) ----------
  // AISC 341-16 §F3.5b: Vp = 0.6·Fy·Alw, Alw = (d − 2tf)·tw, Mp = Fy·Z (Pr/Pc ≤ 0.15 assumed); §F3.4a link rotation limit
  // 0.08 rad for e ≤ 1.6Mp/Vp, 0.02 rad for e ≥ 2.6Mp/Vp, linear between. The link is the beam member flagged as a link; a shear spring
  // (local 2) in series at its i end: Ks = G·Alw/e, yield Ry·Vp, hardening ratio b (program default 0.03).
  OS.EbfLink = (sec, st, e) => {
    if (sec.shape !== 'ISteel' || !(e > 0)) return null;
    const Fy = +st.fy || 250, Ry = +(sec.linkRy || st.Ry || 1.0), E = +st.E || 200000, G = E / (2 * (1 + (+(st.nu ?? 0.3))));
    const Alw = (sec.d - 2 * sec.tf) * sec.tw, Z = sec.bf * sec.tf * (sec.d - sec.tf) + sec.tw * (sec.d - 2 * sec.tf) ** 2 / 4;
    const Vp = 0.6 * Fy * Alw / 1000, Mp = Fy * Z * 1e-6, rho = e * Vp / Mp, gCap = rho <= 1.6 ? 0.08 : rho >= 2.6 ? 0.02 : 0.08 - (rho - 1.6) * 0.06;
    return { Fy, Ry, Alw, Vp, Mp, e, rho, gCap, type: rho <= 1.6 ? 'shear' : rho >= 2.6 ? 'flexure' : 'intermediate', Ks: G * 1000 * Alw * 1e-6 / e, b: +(sec.linkB ?? 0.03) };
  };
  // ---------- diagonally reinforced coupling beam (F9) ----------
  // ACI 318-19 §18.10.7.4 (SI): Vn = 2·Avd·fy·sin α ≤ 0.83√f′c·Acw, Acw = b·h, tan α = (h − 2·yd)/ln (yd = face to centroid of a diagonal group);
  // §18.10.7.1–3: ln/h ≥ 4 → design as a beam (§18.6); ln/h < 2 with Vu > 0.33λ√f′c·Acw → diagonal bars required; between, either.
  // Model: shear spring (Steel01, Ks = Gc·Acw/ln with Gc = Ec/2.4, yield = over·Vn, hardening 1 %, program defaults) in series with the beam.
  OS.CouplingBeam = (M, sec, ln) => {
    if (sec.shape !== 'RectRC' || sec.cbDiag !== 'ya' || !(ln > 0)) return null;
    const cm = OS.matByName(M, sec.mat) || { fc: 30 }, rb = OS.matByName(M, sec.cbRebar || sec.rebarMat) || { fy: 420 }, fc = +cm.fc || 30, fy = +rb.fy || 420, Ec = +cm.E || 4700 * Math.sqrt(fc);
    const h = +sec.h, b = +sec.b, Acw = b * h, yd = +sec.cbDy || 100, Avd = +sec.cbAvd || 0, lnmm = ln * 1000, alpha = Math.atan(Math.max(0, h - 2 * yd) / lnmm);
    const Vd = 2 * Avd * fy * Math.sin(alpha) / 1000, Vmax = 0.83 * Math.sqrt(fc) * Acw / 1000, Vn = Math.min(Vd, Vmax), over = +(sec.cbOver || 1.0);
    const ar = lnmm / h, cls = ar >= 4 ? 'beam (§18.6)' : ar < 2 ? 'diagonal bars required if Vu > 0.33√f′c·Acw' : 'diagonal or beam';
    return { fc, fy, h, b, Acw, Avd, yd, alpha, Vd, Vmax, Vn, over, Vlim: 0.33 * Math.sqrt(fc) * Acw / 1000, ar, cls, Ks: Ec / 2.4 * 1000 * Acw * 1e-6 / ln, b1: 0.01 };
  };
  // columns standing on the edge of a wall panel (both ends are wall-area joints): with Hinge / Elastic behaviour their axial stiffness stays
  // elastic, so they carry the wall overturning as unlimited tension / compression and the pushover base shear keeps rising (B7)
  OS.wallEdgeColumns = (M) => {
    const wn = new Set((M.areas || []).filter(a => a.kind === 'Wall').flatMap(a => a.nodes));
    if (!wn.size) return [];
    return (M.frames || []).filter(f => f.kind === 'Column' && wn.has(f.i) && wn.has(f.j)).filter(f => { const s = (M.frameSections || []).find(x => x.name === f.sec); return s && (s.behavior === 'Hinge' || s.behavior === 'Elastic'); }).map(f => f.id);
  };
  // SNI 1726:2019 §7.8.4.3 (= ASCE 7-16 §12.8.4.3) torsional amplification per level from a result: Ax = (δmax/(1.2·δavg))², 1 ≤ Ax ≤ 3,
  // δ = displacements of the level in the load direction (δavg = (δmax + δmin)/2 of the extreme points); needed only with torsional irregularity 1a/1b.
  // R: results object, r: one case, dir 0 (X) / 1 (Y); returns [{story, z, dmax, davg, ratio, Ax}]
  OS.torsionAx = (R, r, dir) => {
    if (!R || !r || !r.disp) return []; const d = r.disp.max || r.disp, at = {};
    (R.model.nodes || []).forEach(n => { if (+n[0] < 100000) (at[(+n[3]).toFixed(3)] = at[(+n[3]).toFixed(3)] || []).push(n); });
    return (R.model.stories || []).slice().sort((a, b) => a.z - b.z).slice(1).map(st => {
      const v = (at[(+st.z).toFixed(3)] || []).map(n => d[n[0]] ? Math.abs(d[n[0]][dir]) : null).filter(x => x != null);
      if (!v.length) return null; const mx = Math.max(...v), mn = Math.min(...v), avg = (mx + mn) / 2, ratio = avg > 1e-12 ? mx / avg : 1;
      return { story: st.name, z: st.z, dmax: mx, davg: avg, ratio, Ax: Math.min(3, Math.max(1, (ratio / 1.2) ** 2)) };
    }).filter(Boolean);
  };
  // drift ratio at axial failure of a shear-damaged column, Elwood & Moehle (2005): (4/100)(1 + tan²θ)/(tanθ + P·s/(Ast·fyt·dc·tanθ)), θ = 65°
  OS.axialFailDrift = (P, s, Ast, fyt, dc) => { const t = Math.tan(65 * Math.PI / 180); return 0.04 * (1 + t * t) / (t + P * s / (Ast * fyt * dc * t)); };
  // ---------- old-building details (X3): short lap splices and plain bars ----------
  // ACI 318-19 Eq. 25.4.2.4a (SI): ld = fy/(1.1λ√f′c) · ψtψeψsψg/((cb + Ktr)/db) · db, √f′c ≤ 8.3 MPa (§25.4.1.4), (cb + Ktr)/db ≤ 2.5,
  // Ktr = 40Atr/(s·n) (Eq. 25.4.2.4b), ψs = 0.8 for db ≤ 19 mm, ψg = 1.0 / 1.15 / 1.3 for fy ≤ 420 / ≤ 550 / higher, ψt = ψe = 1, ld ≥ 300 mm.
  // Plain (smooth) bars: ld twice that of deformed bars (ASCE 41-17). Splice stress (ASCE 41-17 §10.3.5, after Cho & Pincheira 2006):
  // fs = 1.25·fy·(lb/ld)^(2/3) ≤ 1.25fy (deformation-controlled) — the rebar yield strength of the section is reduced to fs when fs < fy.
  OS.OldRC = {
    ld(M, s) {
      const rb = OS.matByName(M, s.rebarMat) || { fy: 420 }, cm = OS.matByName(M, s.mat) || { fc: 30 }, fy = +rb.fy || 420, fc = +cm.fc || 30;
      const db = +s.dia || 19, cov = +s.cover || 40, dt = +s.tie || 10, st = +s.sTie || 150, legs = +(s.legsX ?? 2);
      const lay = OS.rebarLayout(s), faceY = Math.max(...lay.map(p => p[0])), face = lay.filter(p => Math.abs(p[0] - faceY) < 1);
      const zs = face.map(p => p[1]).sort((a, b) => a - b), gap = zs.length > 1 ? Math.min(...zs.slice(1).map((z, i) => z - zs[i])) : 1e9;
      const cb = Math.min(cov + dt + db / 2, gap / 2), Ktr = 40 * legs * Math.PI * dt * dt / 4 / (st * Math.max(1, face.length));
      const conf = Math.min(2.5, (cb + Ktr) / db), psiS = db <= 19 ? 0.8 : 1, psiG = fy <= 420 ? 1 : fy <= 550 ? 1.15 : 1.3;
      let ld = Math.max(300, fy / (1.1 * Math.min(8.3, Math.sqrt(fc))) * psiS * psiG / conf * db); const plain = s.barType === 'plain';
      if (plain) ld *= 2;
      return { ld, fy, fc, db, cb, Ktr, conf, psiS, psiG, plain };
    },
    splice(M, s) {
      const lb = +s.lapLen || 0; if (!(lb > 0) || !['RectRC', 'CircRC'].includes(s.shape)) return null;
      const d = OS.OldRC.ld(M, s), fs = Math.min(1.25 * d.fy, 1.25 * d.fy * Math.pow(lb / d.ld, 2 / 3));
      return Object.assign(d, { lb, ratio: lb / d.ld, fs, factor: Math.min(1, fs / d.fy) });
    },
    // model and section copies with the reduced rebar (used for fiber sections and automatic hinges)
    eff(M, s) {
      const sp = OS.OldRC.splice(M, s); if (!sp || sp.factor >= 0.999) return { M, s, sp };
      const rb = OS.matByName(M, s.rebarMat) || { name: s.rebarMat, type: 'Rebar', model: 'Steel02', fy: 420, E: 200000 };
      const nm = `${rb.name}~lap${Math.round(sp.factor * 1000)}`, rb2 = Object.assign({}, rb, { name: nm, fy: +(sp.fy * sp.factor).toFixed(2) });
      if (rb.fu) rb2.fu = Math.max(+rb.fu * sp.factor, rb2.fy * 1.01);
      return { M: Object.assign({}, M, { materials: (M.materials || []).concat([rb2]) }), s: Object.assign({}, s, { rebarMat: nm }), sp, rb2 };
    },
  };
  const MPA = 1000; // MPa -> kN/m²

  // RC sections with Behavior = Hinge and "Automatic IMK from this section": (re)generate IMK_<section> before building
  // sensible defaults from where the section is used: beams ν = 0, columns ν = 0.1; L = mean length of those members
  OS.hingeDefaults = (M, o) => {
    const fr = (M.frames || []).filter(f => f.sec === o.name), nd = {}; (M.nodes || []).forEach(n => nd[n.id] = n);
    const Ls = fr.map(f => { const a = nd[f.i], b = nd[f.j]; return a && b ? Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) : 0; }).filter(x => x > 0);
    const beam = fr.length ? fr.every(f => f.kind === 'Beam') : /^B/i.test(o.name || '');
    return { nu: beam ? 0 : 0.1, L: Ls.length ? +(Ls.reduce((a, b) => a + b, 0) / Ls.length).toFixed(2) : 3.5 };
  };
  OS.syncAutoHinges = (M) => {
    const out = [];
    (M.frameSections || []).forEach(o => {
      const rc = ['RectRC', 'CircRC', 'PolyRC'].includes(o.shape), stl = o.shape === 'ISteel';
      if (o.behavior !== 'Hinge' || !(rc || stl) || !OS.SecTools || !OS.SecTools.imk) return;
      const src = o.hingeSrc || ((o.hingeMat && o.hingeMat !== '(choose)' && !((OS.matByName(M, o.hingeMat) || {}).autoFrom)) ? 'Choose a material' : 'Automatic IMK from this section');
      if (src !== 'Automatic IMK from this section') return;
      const dh = OS.hingeDefaults(M, o); if (o.hinNu === undefined) o.hinNu = dh.nu; if (o.hinL === undefined) o.hinL = dh.L;
      const ef = stl ? { M, s: o } : OS.OldRC.eff(M, o);   // short lap splice: reduced rebar strength in the moment–curvature
      if (ef.sp && ef.sp.factor < 0.999) out.push(`Section ${o.name}: short lap splice (lb/ld = ${ef.sp.ratio.toFixed(2)}) — hinge from rebar stress fs = ${ef.sp.fs.toFixed(0)} MPa (ASCE 41-17 §10.3.5).`);
      const r = stl ? OS.SecTools.imkSteel(M, o, { L: +o.hinL, Lb: +(o.hinLb || o.hinL), n: +(o.hinN || 10), thu: +(o.hinThu || 0.2) }) : OS.SecTools.imk(ef.M, ef.s, { nu: +o.hinNu, sTie: +(o.sTie || 100), legsX: +(o.legsX || 2), L: +o.hinL, n: +(o.hinN || 10), thu: +(o.hinThu || 0.2), axis: o.hinAxis || 'z' });
      if (r.error) { out.push(`Section ${o.name}: automatic hinge not computed (${r.error})`); return; }
      const nm = 'IMK_' + o.name; let mt = (M.materials || []).find(x => x.name === nm);
      if (!mt) { mt = { name: nm }; M.materials.push(mt); }
      Object.keys(mt).forEach(k => { if (k !== 'name') delete mt[k]; }); Object.assign(mt, r.mat, { autoFrom: o.name });
      o.hingeSrc = src; o.hingeMat = nm; o.mod = Object.assign(o.mod || {}, stl ? { I3: r.mod } : { I3: r.mod, I2: r.mod });
      if (stl && o.hingeM2 === undefined) o.hingeM2 = false;   // steel beams: the IMK hinge acts on M3 (strong axis) only
    });
    return out;
  };
  OS.buildAnalysis = (M) => {
    const warnings = OS.syncAutoHinges(M).concat(OS.validateModel(M));
    if (OS.Exist) OS.Exist.warnings(M).forEach(w => warnings.push(w));   // existing materials (ASCE 41-17): knowledge level, test scatter
    const S = M.settings || {};
    const g = S.g || 9.81, mesh = Math.max(0.1, +S.meshSize || 1);
    const A = {
      name: M.name, g, units: { force: 'kN', length: 'm', mass: 'ton', time: 's' },
      nodes: [], fix: [], uniax: [], nd: [], sections: [], elements: [], diaphragms: [], hinges: [], infills: [], mvlem: [], friction: [],
      masses: {}, patterns: {}, functions: M.functions, cases: M.cases, combos: M.combos,
      frames: [], shells: [], links: [], stories: [], baseNodes: [], settings: Object.assign({}, S), warnings, secPost: {}, monitors: [],
    };
    // ---------- nodes with merge ----------
    const keyOf = (x, y, z) => `${Math.round(x * 1000)},${Math.round(y * 1000)},${Math.round(z * 1000)}`;
    const nmap = new Map(); const coord = {};
    let nTag = 0;
    const node = (x, y, z) => {
      const k = keyOf(x, y, z);
      if (nmap.has(k)) return nmap.get(k);
      const t = ++nTag; nmap.set(k, t); coord[t] = [x, y, z]; A.nodes.push([t, +x.toFixed(6), +y.toFixed(6), +z.toFixed(6)]); return t;
    };
    const mNode = {}; // model node id -> tag
    M.nodes.forEach(n => { mNode[n.id] = node(n.x, n.y, n.z); });
    const P = (id) => { const n = OS.nodeById(M, id); return [n.x, n.y, n.z]; };

    // ---------- materials ----------
    let mTag = 0;
    const umat = (type, args) => { const t = ++mTag; A.uniax.push({ tag: t, type, args }); return t; };
    const matCache = {};
    const concreteMat = (mat, conf) => {
      const key = mat.name + '|' + (conf || 1);
      if (matCache[key]) return matCache[key];
      const d = OS.Mat.uniax(mat, conf || 1);
      if (d.inner !== undefined) { // wrapper (MinMax): build the wrapped material first
        const im = OS.matByName(M, d.inner);
        if (!im || im === mat) { warnings.push(`Material ${mat.name}: wrapped material '${d.inner}' not found, Elastic used.`); return (matCache[key] = umat('Elastic', [1])); }
        return (matCache[key] = umat(d.type, [concreteMat(im, conf)].concat(d.args)));
      }
      if (d.pre) return (matCache[key] = umat(d.type, [umat(d.pre.type, d.pre.args)].concat(d.args))); // wrapper of a material built in other units (Multiplier)
      return (matCache[key] = umat(d.type, d.args));
    };
    const steelMat = (mat) => concreteMat(mat, 1);
    M.materials.filter(x => x.model === 'Concrete04' && +(x.ftRatio ?? 0.1) > 0 && +(x.et ?? 0.001) < 4 * (x.ftRatio ?? 0.1) * x.fc / x.E)
      .forEach(x => warnings.push(`Material ${x.name} (Concrete04): εt = ${x.et} is very close to the cracking strain ft/Ec — the steep tension drop can stop the analysis. Use εt ≥ ${(8 * (x.ftRatio ?? 0.1) * x.fc / x.E).toFixed(5)} (Parameter calculator) or ft = 0.`));
    // a material definition {type, args, pre?} (from OS.Mat.sectionConcrete) → tag, cached by content
    const defMat = (d) => { const key = 'D|' + JSON.stringify(d); if (matCache[key]) return matCache[key];
      return (matCache[key] = d.pre ? umat(d.type, [umat(d.pre.type, d.pre.args)].concat(d.args)) : umat(d.type, d.args)); };
    const secConc = (s, mat) => { const sc = OS.Mat.sectionConcrete(M, s, mat); if (sc.info && sc.info.frpWarn && !warnings.includes(sc.info.frpWarn)) warnings.push(sc.info.frpWarn); return { core: defMat(sc.core), cov: defMat(sc.cover) }; };
    const getMat = (name) => { const m = OS.matByName(M, name); if (!m) { warnings.push(`Material ${name} missing; using fc30 defaults.`); return OS.defaultMaterials()[0]; } return m; };

    // ---------- frame sections ----------
    let sTag = 0;
    const secInfo = {};
    const frameSection = (name) => {
      if (secInfo[name]) return secInfo[name];
      const s = M.frameSections.find(x => x.name === name);
      if (!s) { warnings.push(`Frame section ${name} missing.`); return null; }
      const mat = getMat(s.mat);
      const p = OS.secProps(s), mod = s.mod || { A: 1, I2: 1, I3: 1, J: 1 };
      const E = mat.E * MPA, Gm = E / (2 * (1 + (mat.nu ?? 0.2)));
      const info = { s, mat, A: p.A, I3: p.I3, I2: p.I2, J: p.J, E, G: Gm, gamma: mat.gamma || 0,
        el: { A: p.A * mod.A, Iz: p.I3 * mod.I3, Iy: p.I2 * mod.I2, J: p.J * mod.J } };
      const cp = OS.Composite.props(M, s);
      if (cp) {   // composite: effective elastic properties referred to the section material (AISC 360-16 §I2), self-weight of steel + concrete
        const Eb = cp.Ebase * MPA; info.el = { A: cp.EA * MPA / Eb, Iz: cp.EI3 * MPA / Eb, Iy: cp.EI2 * MPA / Eb, J: p.J * mod.J };
        info.gamma = cp.kind === 'CFT' ? (cp.gs * cp.As + cp.gc * cp.Ac) / p.A : (cp.gc * cp.Ac + cp.gs * (cp.As + cp.Asr)) / p.A; info.comp = cp;
        (A.composite = A.composite || []).push({ sec: name, kind: cp.kind, C: +cp.C.toFixed(3), EA: Math.round(cp.EA * 1e3), EI3: Math.round(cp.EI3 * 1e3), EI2: Math.round(cp.EI2 * 1e3), As: +(cp.As * 1e6).toFixed(0), Ac: +(cp.Ac * 1e6).toFixed(0), Asr: +(cp.Asr * 1e6).toFixed(0) });
      }
      const cb = OS.CompBeam.props(M, s);
      if (cb) { // composite beam: strong-axis stiffness from the chosen I (positive-moment value used along the whole member; program choice)
        if (s.behavior !== 'Fiber') info.el.Iz = cb.Iuse * 1e-12 * mod.I3; info.cbeam = cb;
        (A.compBeams = A.compBeams || []).push({ sec: name, beff: cb.beff, tc: cb.tc, hr: cb.hr, Qn: +(cb.Qn / 1000).toFixed(1), nS: cb.nS, eta: +cb.eta.toFixed(3), MnPos: +cb.MnPos.toFixed(1), Mp: +cb.Mp.toFixed(1), MnNeg: +cb.MnNeg.toFixed(1),
          Is: +(cb.Is * 1e-6).toFixed(0), Itr: +(cb.Itr * 1e-6).toFixed(0), Ilb: +(cb.Ilb * 1e-6).toFixed(0), pick: cb.pick, fiber: s.behavior === 'Fiber' });
      }
      { // geometry/material summary used by the runner (fiber strains) and the post-processor (cracks, yield)
        const mm = 1e-3, rb = (s.shape === 'RectRC' || s.shape === 'CircRC' || s.shape === 'PolyRC') ? getMat(s.rebarMat) : null;
        const pg = s.shape === 'PolyRC' ? OS.polyGeom(s) : null;
        const hh = pg ? Math.max(...pg.pts.map(p => Math.abs(p[0]))) * mm : (s.h || s.d || s.D || 0) * mm / 2, bb = pg ? Math.max(...pg.pts.map(p => Math.abs(p[1]))) * mm : (s.b || s.bf || s.D || 0) * mm / 2;
        A.secPost[name] = { shape: s.shape, fiber: s.behavior === 'Fiber', A: p.A, I2: p.I2 * (s.behavior === 'Fiber' ? 1 : mod.I2), I3: p.I3 * (s.behavior === 'Fiber' ? 1 : mod.I3), hy: hh, bz: bb,
          round: /Circ|Pipe/.test(s.shape), mat: mat.type, E: mat.E * MPA, ft: (mat.ftRatio || 0.1) * (mat.fc || 0) * MPA, fc: (mat.fc || 0) * MPA, ecu: mat.ecu || 0.0035,
          fy: (rb ? rb.fy : mat.fy || 0) * MPA, Es: (rb ? rb.E : mat.E) * MPA, bars: rb ? OS.rebarLayout(s).map(([y, z]) => [y * mm, z * mm]) : [], np: S.intPts || 5 };
      }
      if (s.behavior === 'Fiber') {
        const tag = ++sTag, mm = 1e-3, patches = [], fibers = [];
        const isRC = s.shape === 'RectRC' || s.shape === 'CircRC' || s.shape === 'PolyRC';
        if (s.shape === 'PolyRC') {
          const { core, cov } = secConc(s, mat);
          OS.polyFibers(s).forEach(f => fibers.push([f.y, f.z, f.A, f.core ? core : cov]));
        } else if (s.shape === 'RectRC') {
          const h = s.h * mm, b = s.b * mm, c = s.cover * mm;
          const { core, cov } = secConc(s, mat);
          const ny = Math.max(6, Math.round(s.h / 40)), nz = Math.max(4, Math.round(s.b / 60));
          const enc = info.comp && info.comp.kind === 'SRC' ? info.comp.I : null;
          if (!enc) patches.push({ kind: 'rect', mat: core, ny, nz, y1: -h / 2 + c, z1: -b / 2 + c, y2: h / 2 - c, z2: b / 2 - c });
          else {   // SRC: core concrete as a fiber grid without the cells inside the steel I, then the I as steel patches
            const d = enc.d * mm, bf = enc.bf * mm, tf = enc.tf * mm, tw = enc.tw * mm, gy = Math.max(12, Math.round(s.h / 25)), gz = Math.max(10, Math.round(s.b / 25));
            const y0 = -h / 2 + c, z0 = -b / 2 + c, dy = (h - 2 * c) / gy, dz = (b - 2 * c) / gz;
            const inI = (y, z) => (Math.abs(y) <= d / 2 && Math.abs(y) >= d / 2 - tf && Math.abs(z) <= bf / 2) || (Math.abs(y) < d / 2 - tf && Math.abs(z) <= tw / 2);
            for (let i = 0; i < gy; i++) for (let j = 0; j < gz; j++) { const y = y0 + (i + 0.5) * dy, z = z0 + (j + 0.5) * dz; if (!inI(y, z)) fibers.push([y, z, dy * dz, core]); }
            const sm = steelMat(info.comp.ist && info.comp.ist.name ? info.comp.ist : getMat(enc.mat));
            patches.push({ kind: 'rect', mat: sm, ny: 2, nz: 8, y1: d / 2 - tf, z1: -bf / 2, y2: d / 2, z2: bf / 2 });
            patches.push({ kind: 'rect', mat: sm, ny: 2, nz: 8, y1: -d / 2, z1: -bf / 2, y2: -d / 2 + tf, z2: bf / 2 });
            patches.push({ kind: 'rect', mat: sm, ny: 10, nz: 1, y1: -d / 2 + tf, z1: -tw / 2, y2: d / 2 - tf, z2: tw / 2 });
          }
          patches.push({ kind: 'rect', mat: cov, ny: 2, nz, y1: h / 2 - c, z1: -b / 2, y2: h / 2, z2: b / 2 });
          patches.push({ kind: 'rect', mat: cov, ny: 2, nz, y1: -h / 2, z1: -b / 2, y2: -h / 2 + c, z2: b / 2 });
          patches.push({ kind: 'rect', mat: cov, ny, nz: 2, y1: -h / 2 + c, z1: -b / 2, y2: h / 2 - c, z2: -b / 2 + c });
          patches.push({ kind: 'rect', mat: cov, ny, nz: 2, y1: -h / 2 + c, z1: b / 2 - c, y2: h / 2 - c, z2: b / 2 });
        } else if (s.shape === 'CircRC') {
          const R = s.D * mm / 2, c = s.cover * mm;
          const { core, cov } = secConc(s, mat);
          patches.push({ kind: 'circ', mat: core, nc: 16, nr: 6, yc: 0, zc: 0, ri: 0, ro: R - c, a1: 0, a2: 360 });
          patches.push({ kind: 'circ', mat: cov, nc: 16, nr: 2, yc: 0, zc: 0, ri: R - c, ro: R, a1: 0, a2: 360 });
        } else {
          const fat = (t) => s.fatigue === 'ya' ? umat('Fatigue', [t, '-E0', +(s.fatE0 ?? 0.191), '-m', +(s.fatM ?? -0.458)]) : t; // low-cycle fatigue (Uriz & Mahin)
          let st = fat(steelMat(mat)), stF = st, stW = st;
          if (s.localBuckle === 'ya' && (s.shape === 'ISteel' || s.shape === 'Box')) {   // plate local buckling (F5): Hysteretic envelope per plate
            const ev = OS.LocalBuckle.plates(s).map(pl => OS.LocalBuckle.env(mat, pl, s));
            // stresses (|x| > 1) in MPa → kN/m², strains unchanged; the pinch/damage tail (1, 1, 0, 0, 0) stays as is
            const conv = (e) => { const a = e.args.slice(); [0, 2, 4, 6, 8, 10].forEach(i => { a[i] = +(a[i] * MPA).toPrecision(8); }); return fat(umat('Hysteretic', a)); };
            stF = conv(ev[0]); stW = conv(ev[1]);
            (A.localBuckle = A.localBuckle || []).push({ sec: name, plates: ev.map(e => ({ part: e.part, slender: e.slender, scr: +e.scr.toFixed(0), peak: +e.peak.toFixed(0), elb: +e.elb.toFixed(5), ey: +e.ey.toFixed(5), eres: +e.eres.toFixed(5), res: e.res })) });
          }
          if (s.shape === 'ISteel') {
            const d = s.d * mm, bf = s.bf * mm, tf = s.tf * mm, tw = s.tw * mm;
            patches.push({ kind: 'rect', mat: stF, ny: 2, nz: 8, y1: d / 2 - tf, z1: -bf / 2, y2: d / 2, z2: bf / 2 });
            patches.push({ kind: 'rect', mat: stF, ny: 2, nz: 8, y1: -d / 2, z1: -bf / 2, y2: -d / 2 + tf, z2: bf / 2 });
            patches.push({ kind: 'rect', mat: stW, ny: 10, nz: 1, y1: -d / 2 + tf, z1: -tw / 2, y2: d / 2 - tf, z2: tw / 2 });
            if (info.cbeam) { const c = info.cbeam; // slab above the top flange (local y up for beams), full interaction; ribs ignored
              patches.push({ kind: 'rect', mat: concreteMat(getMat(s.slabMat), 1), ny: 6, nz: 8, y1: c.yb * mm, z1: -c.beff * mm / 2, y2: c.ytop * mm, z2: c.beff * mm / 2 });
              if (c.Asr > 0) fibers.push([(c.yb + c.tc / 2) * mm, 0, c.Asr * mm * mm, steelMat((s.compRebarMat && getMat(s.compRebarMat)) || { name: 'cbRebar', type: 'Rebar', model: 'Steel02', fy: 420, E: 200000 })]); }
          } else if (s.shape === 'Box') {
            const d = s.d * mm, b = s.b * mm, t = s.t * mm;
            patches.push({ kind: 'rect', mat: stF, ny: 2, nz: 8, y1: d / 2 - t, z1: -b / 2, y2: d / 2, z2: b / 2 });
            patches.push({ kind: 'rect', mat: stF, ny: 2, nz: 8, y1: -d / 2, z1: -b / 2, y2: -d / 2 + t, z2: b / 2 });
            patches.push({ kind: 'rect', mat: stW, ny: 8, nz: 1, y1: -d / 2 + t, z1: -b / 2, y2: d / 2 - t, z2: -b / 2 + t });
            patches.push({ kind: 'rect', mat: stW, ny: 8, nz: 1, y1: -d / 2 + t, z1: b / 2 - t, y2: d / 2 - t, z2: b / 2 });
            if (info.comp) patches.push({ kind: 'rect', mat: concreteMat(getMat(s.fillMat), +s.fillConfK || 1), ny: 10, nz: 8, y1: -d / 2 + t, z1: -b / 2 + t, y2: d / 2 - t, z2: b / 2 - t });
          } else if (s.shape === 'Pipe') {
            const ro = s.D * mm / 2, ri = ro - s.t * mm;
            patches.push({ kind: 'circ', mat: st, nc: 24, nr: 2, yc: 0, zc: 0, ri, ro, a1: 0, a2: 360 });
            if (info.comp) patches.push({ kind: 'circ', mat: concreteMat(getMat(s.fillMat), +s.fillConfK || 1), nc: 16, nr: 6, yc: 0, zc: 0, ri: 0, ro: ri, a1: 0, a2: 360 });
          } else if (s.shape === 'Rect' || s.shape === 'Circ' || s.shape === 'General') {
            warnings.push(`Section ${name}: fiber behavior needs an RC or steel shape; using elastic.`);
            secInfo[name] = info; return info;
          }
        }
        if (isRC) {
          const ef = OS.OldRC.eff(M, s), rb = steelMat(ef.rb2 || getMat(s.rebarMat));
          if (ef.rb2) warnings.push(`Section ${name}: short lap splice (lb/ld = ${ef.sp.ratio.toFixed(2)}${ef.sp.plain ? ', plain bars' : ''}) — rebar strength reduced to fs = ${ef.sp.fs.toFixed(0)} MPa over the whole member (ASCE 41-17 §10.3.5).`);
          OS.rebarBars(s).forEach(([y, z, Ab]) => fibers.push([y * mm, z * mm, Ab * mm * mm, rb]));
        }
        A.sections.push({ tag, name, type: 'Fiber', GJ: Gm * p.J * (mod.J || 1), patches, fibers });
        info.fiberTag = tag;
        if (isRC && s.bondSlip === 'ya') {
          // bond-slip / strain penetration at the column base (B3, Zhao & Sritharan 2007): zeroLengthSection with the same fibers,
          // rebar → Bond_SP01 (stress – slip), Sy = 2.54[db/8437 · fy/√f′c · (2α + 1)]^(1/α) + 0.34 mm (α = 0.4, MPa), Su = 35Sy (program default,
          // from the limited tests quoted by the authors), b = 0.4, R = 0.7 (ranges 0.3–0.5 and 0.5–1.0);
          // concrete → Concrete01, perfectly plastic at 0.8 of its strength as suggested by the authors; its strains are scaled by the
          // equivalent length Le = Sy/εy so concrete and steel deform alike (program assumption — results are not sensitive to it per the authors).
          const rbm = getMat(s.rebarMat), fy = +rbm.fy || 420, fu = +rbm.fu || 1.25 * fy, Es = +rbm.E || 200000, fc = +mat.fc || 30, db = +s.dia || 19;
          const al = 0.4, Sy = (2.54 * Math.pow(db / 8437 * fy / Math.sqrt(fc) * (2 * al + 1), 1 / al) + 0.34) / 1000, Su = (+s.bsSu || 35) * Sy, Le = Sy / (fy / Es);
          const bond = umat('Bond_SP01', [fy * MPA, +Sy.toPrecision(6), fu * MPA, +Su.toPrecision(6), +(s.bsB ?? 0.4), +(s.bsR ?? 0.7)]);
          const conc = (k) => umat('Concrete01', [-k * fc * MPA, +(-0.002 * Le).toPrecision(6), -0.8 * k * fc * MPA, +(-0.02 * Le).toPrecision(6)]);
          const { core: cTag } = secConc(s, mat), cK = Math.max(1, +s.confK || 1), cCore = conc(cK), cCov = conc(1);
          const rbTag = steelMat(OS.OldRC.eff(M, s).rb2 || getMat(s.rebarMat)), bt = ++sTag;
          A.sections.push({ tag: bt, name: name + '_bond', type: 'Fiber', GJ: Gm * p.J * (mod.J || 1), patches: patches.map(q => Object.assign({}, q, { mat: q.mat === cTag ? cCore : cCov })), fibers: fibers.map(f => [f[0], f[1], f[2], f[3] === rbTag ? bond : f[3] === cTag ? cCore : cCov]) });
          info.bsTag = bt; info.bs = { Sy: +(Sy * 1000).toFixed(3), Su: +(Su * 1000).toFixed(2), Le: +Le.toFixed(3) };
        }
        if (s.integ === 'HingeRadau') { // elastic interior between the two plastic-hinge regions (effective stiffness modifiers apply)
          const et = ++sTag; A.sections.push({ tag: et, name: name + '_int', type: 'Elastic', args: [E, info.el.A, info.el.Iz, info.el.Iy, Gm, info.el.J] });
          info.elTag = et; info.lp = ((s.lp || 0.5 * (s.h || s.d || s.D || 500))) * mm;
        }
      }
      secInfo[name] = info; return info;
    };

    // ---------- shell sections ----------
    const shellInfo = {};
    const shellSection = (name) => {
      if (shellInfo[name]) return shellInfo[name];
      const s = M.shellSections.find(x => x.name === name);
      if (!s) { warnings.push(`Shell section ${name} missing.`); return null; }
      const mat = getMat(s.mat), t = s.t / 1000, E = mat.E * MPA, nu = mat.nu ?? 0.2;
      const rbm = OS.matByName(M, s.rebarMat) || M.materials.find(x => x.type === 'Rebar') || { fy: 420, E: 200000 };
      if (s.model === 'MVLEM' || s.model === 'SFI-MVLEM') { // RC wall macro-model: MVLEM_3D / SFI_MVLEM_3D per story panel
        const rb = rbm, sfi = s.model === 'SFI-MVLEM';
        const info = { s, mat, t, gamma: mat.gamma || 0, mvlem: true, sfi, E, nu, G: E / (2 * (1 + nu)), m: Math.max(4, Math.round(s.nf || 8)),
          rhoW: +(s.rhoV ?? 0.0025), rhoB: +(s.rhoB ?? 0.02), rhoH: +(s.rhoH ?? 0.0025), bFrac: +(s.bFrac ?? 0.15), ft: (mat.ftRatio || 0.1) * mat.fc * MPA, fy: (rb.fy || 420) * MPA, Es: (rb.E || 200000) * MPA };
        if (!sfi) Object.assign(info, { mC: concreteMat(mat, 1), mCb: concreteMat(mat, s.confK || 1), mS: steelMat(rb) });
        else { // SFI_MVLEM_3D (Kolozvari et al. 2021): every macro-fiber is an RC panel, nDMaterial FSAM (needs ConcreteCM)
          // FSAM(rho, sX, sY, conc, rouX, rouY, nu, alfadow): sX horizontal and sY vertical steel (SteelMPF), ρx = ρh, ρy = ρv (web) or ρ boundary
          const ccm = (K) => { const d = OS.Mat.uniax(Object.assign({}, mat, { model: 'ConcreteCM' }), K); return d.pre ? umat(d.type, [umat(d.pre.type, d.pre.args)].concat(d.args)) : umat(d.type, d.args); };
          const smpf = (() => { const d = OS.Mat.uniax(Object.assign({}, rb, { model: 'SteelMPF' }), 1); return d.pre ? umat(d.type, [umat(d.pre.type, d.pre.args)].concat(d.args)) : umat(d.type, d.args); })();
          const cW = ccm(1), cB = ccm(s.confK || 1), fnu = +(s.sfiNu ?? 0.1), fal = +(s.sfiAlfa ?? 0.01);
          if (!(fnu > 0 && fnu < 1.5)) warnings.push(`Wall section ${s.name}: FSAM friction coefficient ν = ${fnu} outside 0 < ν < 1.5.`);
          if (!(fal > 0 && fal < 0.05)) warnings.push(`Wall section ${s.name}: FSAM dowel coefficient αdow = ${fal} outside 0 < αdow < 0.05.`);
          const ndAdd = (type, args) => { const tg = A.nd.length + 1; A.nd.push({ tag: tg, type, args }); return tg; };
          info.fsamW = ndAdd('FSAM', [0.0, smpf, smpf, cW, info.rhoH, info.rhoW, fnu, fal]);
          info.fsamB = ndAdd('FSAM', [0.0, smpf, smpf, cB, info.rhoH, info.rhoB, fnu, fal]);
        }
        shellInfo[name] = info; return info;
      }
      if (s.model === 'Infill') { // masonry infill → equivalent diagonal struts (no shell elements)
        const EmM = s.masonry && s.masonry !== 'Custom Em' ? (/900/.test(s.masonry) ? 900 : 550) * (s.fm || 4) : (s.Em || 2200); // TMS 402 / ASCE 41: Em = 550 f′m clay, 900 f′m concrete masonry
        const fm = (s.fm || 4) * MPA, Em = EmM * MPA, em = s.em || 2 * (s.fm || 4) / EmM, eu = s.eu || 0.008;
        const info = { s, mat, t, gamma: 0, infill: true, fm, Em, em, eu, matTag: umat('Concrete01', [-fm, -em, -0.2 * fm, -eu]) };
        shellInfo[name] = info; return info;
      }
      const info = { s, mat, t, gamma: mat.gamma || 0, E: E * (s.mod || 1), nu, ft: (mat.ftRatio || 0.1) * mat.fc * MPA, fc: mat.fc * MPA, layered: s.model === 'ShellLayered', fy: (rbm.fy || 420) * MPA, Es: (rbm.E || 200000) * MPA };
      if (s.model === 'Membrane') { shellInfo[name] = info; return info; }
      const tag = ++sTag;
      if (s.model === 'ShellLayered') {
        // Nonlinear RC wall / slab: LayeredShell = cover + rebar layers (PlateRebar 0°/90°) + concrete core layers.
        // Concrete law: 'ASDConcrete3D' (Petracca et al., plastic-damage, wrapped by PlateFiber) — recommended — or the
        // classic 'PlasticDamageConcretePlaneStress' (wrapped by PlateFromPlaneStress). Element: ASDShellQ4 (recommended),
        // ShellDKGQ, ShellNLDKGQ or ShellMITC4. Boundary zones (bFrac of the wall length at each end) get their own section
        // with ρB and the confined concrete (confK). Units kN, m.
        const law = s.ndModel || 'ASDConcrete3D', rb = steelMat(getMat(s.rebarMat || 'BJTS420'));
        const ndAdd = (type, args) => { const tg = A.nd.length + 1; A.nd.push({ tag: tg, type, args }); return tg; };
        const concrete = (K) => {
          const fcK = K * mat.fc * MPA, ftK = (mat.ftRatio || 0.1) * mat.fc * MPA;
          if (law === 'ASDConcrete3D') {
            const a3 = [E, nu, '-fc', fcK, '-ft', ftK]; if (s.ndImplex) a3.push('-implex'); if (+s.ndCrackPlanes) a3.push('-crackPlanes', 4, 4, 45.0);
            return ndAdd('PlateFiber', [ndAdd('ASDConcrete3D', a3)]);
          }
          return ndAdd('PlateFromPlaneStress', [ndAdd('PlasticDamageConcretePlaneStress', [E, nu, ftK, fcK]), E / (2 * (1 + nu))]);
        };
        const rV = ndAdd('PlateRebar', [rb, 90]), rH = ndAdd('PlateRebar', [rb, 0]);
        const layered = (rhoV, rhoH, K) => {
          const cC = concrete(K), cCov = K > 1 ? concrete(1) : cC, tg = ++sTag;
          const rv = rhoV * t / 2, rh = rhoH * t / 2, cover = Math.min(0.04, t * 0.15), core = t - 2 * cover - 2 * (rv + rh), n = Math.max(2, +s.nCore || 4);
          const layers = [[cCov, cover], [rH, rh], [rV, rv]]; for (let i = 0; i < n; i++) layers.push([cC, core / n]); layers.push([rV, rv], [rH, rh], [cCov, cover]);
          A.sections.push({ tag: tg, name: name + (K > 1 ? '-BE' : ''), type: 'LayeredShell', layers, fallback: { E: E * (s.mod || 1), nu, h: t } });
          return tg;
        };
        info.ele = s.shellEle || 'ASDShellQ4';
        const web = layered(+(s.rhoV ?? 0.0025), +(s.rhoH ?? 0.0025), 1);
        info.tagBE = +(s.rhoB || 0) > 0 && +(s.bFrac || 0) > 0 && s.kind === 'Wall' ? layered(+s.rhoB, +(s.rhoH ?? 0.0025), +(s.confK || 1)) : null;
        info.bFrac = +(s.bFrac || 0);
        info.tag = web; shellInfo[name] = info; return info;
      } else {
        A.sections.push({ tag, name, type: 'ElasticMembranePlateSection', args: [E * (s.mod || 1), nu, t, 0] });
        info.ele = 'ShellMITC4';
      }
      info.tag = tag; shellInfo[name] = info; return info;
    };

    // ---------- mass + loads accumulators ----------
    const addMass = (tag, m) => { if (!(m > 0)) return; A.masses[tag] = (A.masses[tag] || 0) + m; };
    const pat = (name) => (A.patterns[name] = A.patterns[name] || { nodal: {}, ele: [] });
    const addNodal = (pname, tag, F) => { const p = pat(pname); const r = p.nodal[tag] || (p.nodal[tag] = [0, 0, 0, 0, 0, 0]); for (let i = 0; i < 6; i++) r[i] += F[i] || 0; };
    const swPats = M.patterns.filter(p => +p.sw);
    const ms = M.massSource || { selfWeight: true, patterns: [] };
    const massPatSF = {}; (ms.patterns || []).forEach(x => { massPatSF[x.pat] = (massPatSF[x.pat] || 0) + (+x.sf || 0); });
    // gravity weight W (kN) at node → mass + load in self-weight patterns
    const weightAt = (tag, W, isSelf, pname) => {
      if (isSelf) { if (ms.selfWeight) addMass(tag, W / g); swPats.forEach(p => addNodal(p.name, tag, [0, 0, -W * p.sw])); }
      else { addNodal(pname, tag, [0, 0, -W]); if (massPatSF[pname]) addMass(tag, W * massPatSF[pname] / g); }
    };

    // ---------- areas: any planar polygon, openings, meshing ----------
    const tOn = (c, a, b) => { const d = V.sub(b, a); return V.dot(V.sub(c, a), d) / V.dot(d, d); };
    const onSeg = (c, a, b) => { const d = V.sub(b, a), L2 = V.dot(d, d); if (L2 < 1e-12) return false; const t = V.dot(V.sub(c, a), d) / L2; return t > -1e-6 && t < 1 + 1e-6 && V.len(V.sub(V.sub(c, a), V.mul(d, t))) < 2e-3; };
    const areaInfo = {}, meshFix = {};
    const openings = M.areas.filter(a => a.kind === 'Opening');
    const loadSeg = Math.max(2, S.loadSeg || 8);
    M.areas.forEach(ar => {
      if (ar.kind === 'Opening') return;
      const si = shellSection(ar.sec); if (!si) return;
      const p = ar.nodes.map(P);
      if (p.length < 3) { warnings.push('Areas with fewer than 3 points are ignored.'); return; }
      const B = OS.Geo.basis(p), pl = OS.Geo.planarity(p);
      if (pl > 0.01) warnings.push(`Area ${ar.sec}: points not coplanar (deviation ${pl.toFixed(3)} m); the mean plane is used.`);
      const q2 = p.map(B.to2);
      const holes = openings.map(o => o.nodes.map(P)).filter(op => op.every(x => Math.abs(V.dot(V.sub(x, B.o), B.n)) < 0.01) && OS.Geo.inPoly(OS.Geo.centroid2(op.map(B.to2)), q2)).map(op => op.map(B.to2));
      const info = { ar, si, B, q2, holes, p, corners: ar.nodes.map(id => mNode[id]) };
      areaInfo[ar.id] = info;
      if (si.mvlem) {
        if (p.length !== 4) { warnings.push(`MVLEM wall ${ar.id}: needs exactly 4 corners; ignored.`); info.skip = true; return; }
        const zs = p.map(x => x[2]), z0 = Math.min(...zs), z1 = Math.max(...zs);
        const bot = p.map((x, k) => k).filter(k => p[k][2] < z0 + 0.01), top = p.map((x, k) => k).filter(k => p[k][2] > z1 - 0.01);
        if (bot.length !== 2 || top.length !== 2 || z1 - z0 < 0.1) { warnings.push(`MVLEM wall ${ar.id}: must be a vertical rectangle (2 bottom, 2 top points); ignored.`); info.skip = true; return; }
        // counter-clockwise in the wall plane: bottom-left, bottom-right, top-right, top-left
        const u = V.sub(p[bot[1]], p[bot[0]]); const [bl, br] = [bot[0], bot[1]];
        const tr = top.reduce((a, k) => V.len(V.sub(p[k], p[br])) < V.len(V.sub(p[a], p[br])) ? k : a, top[0]), tl = top.find(k => k !== tr);
        info.order = [bl, br, tr, tl].map(k => info.corners[k]); info.Lw = V.len(u); info.hw = z1 - z0;
        return;
      }
      if (si.infill) {
        if (p.length !== 4) { warnings.push(`Infill ${ar.id}: needs exactly 4 corners; ignored.`); info.skip = true; return; }
        const zs = p.map(x => x[2]), z0 = Math.min(...zs), z1 = Math.max(...zs), hgt = z1 - z0;
        const bot = p.map((x, k) => k).filter(k => p[k][2] < z0 + 0.01), top = p.map((x, k) => k).filter(k => p[k][2] > z1 - 0.01);
        if (hgt < 0.1 || bot.length !== 2 || top.length !== 2) { warnings.push(`Infill ${ar.id}: must be a vertical panel with 2 bottom and 2 top corners; ignored.`); info.skip = true; return; }
        const [bl, br] = bot, tr = top.reduce((a, k) => V.len(V.sub(p[k], p[br])) < V.len(V.sub(p[a], p[br])) ? k : a, top[0]), tl = top.find(k => k !== tr);
        // ASCE 41-17 Chapter 11 equivalent strut (after Mainstone 1971): λ1 = [Eme·tinf·sin2θ / (4·Efe·Icol·hinf)]^¼, a = 0.175(λ1·hcol)^−0.4·rinf,
        // hcol = column height between beam centrelines, hinf / Linf = clear panel height / length, rinf = clear diagonal, θ = atan(hinf/Linf)
        const onEdge = (f, a_, b_) => { const fi = P(f.i), fj = P(f.j); return onSeg(fi, p[a_], p[b_]) && onSeg(fj, p[a_], p[b_]); };
        const colL = M.frames.find(f => f.kind === 'Column' && onEdge(f, bl, tl)), colR = M.frames.find(f => f.kind === 'Column' && onEdge(f, br, tr)), col = colL || colR;
        const beamT = M.frames.find(f => f.kind === 'Beam' && onEdge(f, tl, tr)), beamB = M.frames.find(f => f.kind === 'Beam' && onEdge(f, bl, br)), depth = (f) => { const x = f && M.frameSections.find(q => q.name === f.sec); return x ? (x.h || x.d || x.D || 0) / 1000 : 0; };
        let Ec = 25e6, Ic = 0.4 ** 4 / 12;
        if (col) { const ci = frameSection(col.sec); if (ci) { Ec = ci.E; Ic = Math.min(ci.el.Iz, ci.el.Iy); } }
        const Lc = V.len(V.sub(p[br], p[bl])), hc = (depth(colL) + depth(colR)) / 2 || (col ? depth(col) : 0);
        const Linf = Math.max(0.1, Lc - hc), hinf = Math.max(0.1, hgt - depth(beamT) / 2 - depth(beamB) / 2), hp = Math.min(1, Math.max(0.2, +(si.s.hRatio || 1)));
        const hinfE = hinf * hp, rinf = Math.hypot(Linf, hinfE), th = Math.atan2(hinfE, Linf);
        const lam = Math.pow(si.Em * si.t * Math.sin(2 * th) / (4 * Ec * Ic * hinfE), 0.25), a0 = 0.175 * Math.pow(lam * hgt * hp, -0.4) * rinf;
        // openings: area ratio from the Opening areas inside the panel (or the section's ratio); Asteris, Giannopoulos & Chrysostomou (2012): λ = 1 − 2αw^0.54 + αw^1.14
        const Apan = Lc * hgt, Aop = (holes || []).reduce((acc, hq) => acc + Math.abs(OS.Geo.area2(hq)), 0), aw = Math.min(0.6, Aop > 0 ? Aop / Apan : +(si.s.openRatio || 0));
        const rf = aw > 0 ? Math.max(0, 1 - 2 * Math.pow(aw, 0.54) + Math.pow(aw, 1.14)) : 1, w = a0 * rf;
        if (aw >= 0.5) warnings.push(`Infill ${ar.id}: opening ratio ${(aw * 100).toFixed(0)} % ≥ 50 % — the strut reduction is outside its usual range; consider omitting the panel.`);
        // strut strength: crushing f′m·a·t, or bed-joint sliding vme·Linf·t/cosθ when vme is given (expected masonry shear strength)
        const Fc = si.fm * w * si.t, Fs = si.s.vme > 0 ? si.s.vme * 1000 * Linf * si.t / Math.cos(th) : Infinity, F = Math.min(Fc, Fs);
        info.strut = { w, A: w * si.t, lam, a0, rf, aw, Linf, hinf: hinfE, hcol: hgt, rinf, th, Fc, Fs, F, hp, col: col && col.id };
        info.dg = rinf; info.sorder = [bl, br, tr, tl].map(k => info.corners[k]);
        if (rf > 0 && F < Fc) info.matTag = umat('Concrete01', [-F / (w * si.t), -si.em, -0.2 * F / (w * si.t), -si.eu]);
        if (hp < 1) { // partial-height infill: the struts end on the columns at hp·h → short columns above
          const zt = z0 + hp * hgt, at = (a_, b_) => { const A_ = p[a_], B_ = p[b_], t = hp; return node(A_[0] + (B_[0] - A_[0]) * t, A_[1] + (B_[1] - A_[1]) * t, A_[2] + (B_[2] - A_[2]) * t); };
          info.topL = at(bl, tl); info.topR = at(br, tr);
          warnings.push(`Infill ${ar.id}: partial height (${(hp * 100).toFixed(0)} %) — the columns are free over ${((1 - hp) * hgt).toFixed(2)} m above the panel (short column): check their shear (Ve = 2Mpr/lu with lu = ${((1 - hp) * hgt).toFixed(2)} m).`);
        }
        return; // struts are created with the other elements below
      }
      if (si.s.model === 'Membrane') {
        info.membrane = true;
        info.trib = OS.Geo.tributary(q2, holes, si.s.dist === 'one' ? 'one' : 'two', L => Math.max(24, Math.ceil(L / 0.1)));
        // subdivide beams on the slab edges so the triangle / trapezoid profile is applied piecewise
        p.forEach((a, k) => { const b = p[(k + 1) % p.length]; M.frames.forEach(f => { const fi = P(f.i), fj = P(f.j); if (onSeg(fi, a, b) && onSeg(fj, a, b)) for (let s2 = 1; s2 < loadSeg; s2++) { const t = s2 / loadSeg; node(fi[0] + (fj[0] - fi[0]) * t, fi[1] + (fj[1] - fi[1]) * t, fi[2] + (fj[2] - fi[2]) * t); } }); });
        // semi-rigid diaphragm (D3): on floors set to 'semi' the slab is also meshed into shells with its in-plane stiffness (ElasticMembranePlateSection,
        // plate bending scaled by Ep_mod = 0.01 so the gravity loads still go to the beams by the yield-line distribution; no extra mass or weight)
        { const zs = p.map(x => x[2]), st = (M.stories || []).find(q => Math.abs(q.elev - zs[0]) < 1e-3);
          if (st && M.diaphragms[st.name] === 'semi' && Math.max(...zs) - Math.min(...zs) < 1e-3) {
            const mm = OS.Geo.meshPolygon(q2, holes, mesh), tg = mm.pts.map(q => { const r = B.to3(q); return node(r[0], r[1], r[2]); });
            info.semiCells = [...mm.quads.map(c => c.map(i => tg[i])), ...mm.tris.map(c => c.map(i => tg[i]))]; info.semiStory = st.name; } }
        return;
      }
      const m = OS.Geo.meshPolygon(q2, holes, mesh);
      const tags = m.pts.map(q => { const r = B.to3(q); return node(r[0], r[1], r[2]); });
      info.cells = [...m.quads.map(c => c.map(i => tags[i])), ...m.tris.map(c => c.map(i => tags[i]))];
    });
    // support restraints spread along supported area edges (e.g. the whole base of a wall)
    Object.values(areaInfo).forEach(info => {
      if (info.membrane || info.skip || info.si.infill || info.si.mvlem) return;
      const cs = info.ar.nodes.map(id => OS.nodeById(M, id));
      info.p.forEach((a, k) => {
        const k2 = (k + 1) % info.p.length, ra = cs[k].restraint || [], rb = cs[k2].restraint || [];
        const r = [0, 1, 2, 3, 4, 5].map(d => (ra[d] && rb[d]) ? 1 : 0); if (!r.some(v => v)) return;
        A.nodes.forEach(([t]) => { if (onSeg(coord[t], a, info.p[k2])) meshFix[t] = meshFix[t] ? meshFix[t].map((v, d) => v || r[d]) : r; });
      });
    });

    // ---------- frames: split at any node lying on them ----------
    let eTag = 0;
    const frameSegs = {}; // model frame id -> [{tag, i, j, L}]
    const allTags = () => A.nodes.map(r => r[0]);
    M.frames.forEach(f => {
      const pi = P(f.i), pj = P(f.j), d = V.sub(pj, pi), L = V.len(d);
      if (L < TOL) return;
      const ts = [];
      allTags().forEach(t => {
        const c = coord[t], w = V.sub(c, pi), s = V.dot(w, d) / (L * L);
        if (s <= 1e-6 || s >= 1 - 1e-6) return;
        const perp = V.len(V.sub(w, V.mul(d, s)));
        if (perp < 2e-3) ts.push([s, t]);
      });
      ts.sort((a, b) => a[0] - b[0]);
      const chain = [mNode[f.i], ...ts.map(x => x[1]), mNode[f.j]];
      frameSegs[f.id] = chain.slice(0, -1).map((t, k) => ({ i: t, j: chain[k + 1] }));
    });

    // releases → duplicate node + zeroLength with soft rotational dof
    let extraTag = 100000;
    const big = S.rigidK || 1e9;
    const relMat = { rigid: umat('Elastic', [big]), soft: umat('Elastic', [1e-3]) };
    const releaseNode = (tag, axes, relFlags) => {
      // relFlags [M2(T about y), M3(about z), T(about x)] in local axes -> map to global rotation dofs 4..6
      const c = coord[tag];
      const dup = ++extraTag; coord[dup] = c; A.nodes.push([dup, c[0], c[1], c[2]]);
      const freeRot = new Set();
      const pick = (v) => { const a = v.map(Math.abs); return 4 + a.indexOf(Math.max(...a)); };
      if (relFlags[0]) freeRot.add(pick(axes.y));
      if (relFlags[1]) freeRot.add(pick(axes.z));
      if (relFlags[2]) freeRot.add(pick(axes.x));
      const mats = [], dirs = [];
      for (let d = 1; d <= 6; d++) { mats.push(freeRot.has(d) ? relMat.soft : relMat.rigid); dirs.push(d); }
      A.elements.push({ tag: ++eTag, type: 'zeroLength', nodes: [tag, dup], mats, dirs, role: 'release' });
      return dup;
    };

    const warned = new Set(); const warnOnce = (k, msg) => { if (!warned.has(k)) { warned.add(k); warnings.push(msg); } };
    const hingeNode = (tag, axes, sec) => {
      // like releaseNode, but the rotations about local z (M3) and local y (M2) get the hinge material
      const m3 = OS.matByName(M, sec.hingeMat), m2 = OS.matByName(M, sec.hingeMat2 || sec.hingeMat);
      if (!m3) { warnings.push(`Section ${sec.name}: hinge material '${sec.hingeMat || '-'}' not found (set Hinge properties = Automatic IMK from this section, or define one in Define › Hinges, Springs, Gaps & Dampers).`); return { node: tag, zl: null, idx: [], K0: [] }; }
      const c = coord[tag]; const dup = ++extraTag; coord[dup] = c; A.nodes.push([dup, c[0], c[1], c[2]]);
      const pick = (v) => { const a = v.map(Math.abs); return 4 + a.indexOf(Math.max(...a)); };
      const d3 = pick(axes.z), d2 = pick(axes.y);
      if (Math.max(...axes.z.map(Math.abs)) < 0.999 || Math.max(...axes.y.map(Math.abs)) < 0.999) warnOnce('skew', 'Lumped hinges on inclined/rotated members are mapped to the nearest global axes (approximation).');
      const t3 = concreteMat(m3, 1), t2 = sec.hingeM2 === false ? relMat.rigid : concreteMat(m2, 1);
      const mats = [], dirs = [];
      for (let d = 1; d <= 6; d++) { mats.push(d === d3 ? t3 : d === d2 ? t2 : relMat.rigid); dirs.push(d); }
      const zl = ++eTag; A.elements.push({ tag: zl, type: 'zeroLength', nodes: [tag, dup], mats, dirs, role: 'hinge' });
      return { node: dup, zl, idx: [d3 - 1, d2 - 1], K0: [OS.Mat.k0(m3), sec.hingeM2 === false ? 0 : OS.Mat.k0(m2)] };
    };
    // shear-critical RC column: shear spring in series at the column top (zeroLength, the two horizontal translations), Hysteretic
    // backbone per direction: elastic GAv/L up to Vn = Vc + Vs (SNI 2847:2019 / ACI 318-19 §22.5, Vc = 0.17(1 + Nu/14Ag)√f′c·bw·d),
    // a near-flat plateau (0.98Vn → Vn, so the tangent never drops to exactly zero) until the drift at shear failure of Elwood & Moehle (2005), Δs/L = 3/100 + 4ρ″ − (1/40)·v/√f′c − (1/40)·P/(Ag f′c) ≥ 1/100
    // (v, f′c in MPa), then a linear drop to the residual strength over an extra drift (program defaults 2 % and 0.2Vn — calibrate; a steeper drop can snap back and stop a pushover).
    // Simplified: the drift limit is turned into a spring deformation by subtracting the elastic flexural drift Vn·L³/(12EI);
    // it does not track the total drift during the analysis as the LimitState material does.
    // Axial failure after shear failure (X2): the drift at axial failure of Elwood & Moehle (2005, shear-friction model),
    // Δa/L = (4/100)·(1 + tan²θ) / (tanθ + P·s/(Ast·fyt·dc·tanθ)), θ = 65° (critical crack angle), P = axial load, Ast = tie legs parallel to
    // the shear at spacing s, dc = core depth parallel to the shear. It is checked after the run against the column drift (the runner tracks it),
    // and reported as a collapse flag — the column is not removed from the model (no element removal / LimitState material).
    const axialDrift = OS.axialFailDrift;   // P in N, s / dc in mm, Ast in mm², fyt in MPa
    const shearNode = (tag, axes, sec, si, Lc, bot) => {
      const mat = si.mat, fc = +mat.fc || 30, rbt = OS.matByName(M, sec.tieMat || sec.rebarMat) || { fy: 420 }, fyt = +rbt.fy || 420;
      const b = +sec.b, hh = +sec.h, cov = +sec.cover || 40, dt = +sec.tie || 10, db = +sec.dia || 19, st = +sec.sTie || 100;
      const nuP = Math.max(0, +(sec.shNu ?? 0.2)), Ag = b * hh, Nu = nuP * Ag * fc, Atie = Math.PI * dt * dt / 4;
      const G = mat.E * MPA / 2.4, I = { y: si.el.Iz, z: si.el.Iy }, E = si.E;
      const dirInfo = (depth, width, legs, Ieff) => {
        const d = depth - cov - dt - db / 2, Av = legs * Atie, Vc = 0.17 * (1 + Nu / (14 * Ag)) * Math.sqrt(fc) * width * d, Vs = Av * fyt * d / st;
        const Vn = (Vc + Vs) / 1000, rho2 = Av / (width * st), v = Vn * 1000 / (width * d);
        const drift = Math.max(0.01, 0.03 + 4 * rho2 - v / (40 * Math.sqrt(fc)) - nuP / 40);
        const Ks = G * (5 / 6) * (Ag * 1e-6) / Lc, e1 = 0.98 * Vn / Ks, df = Vn * Lc ** 3 / (12 * E * Ieff);
        const e2 = Math.max(1.05 * e1, drift * Lc - df), e3 = e2 + (+(sec.shDeg ?? 0.02)) * Lc, r = +(sec.shRes ?? 0.2);
        const dc = depth - 2 * cov - dt, adrift = Math.max(drift, axialDrift(Nu, st, Av, fyt, dc));
        return { Vn: +Vn.toFixed(2), drift: +drift.toFixed(4), adrift: +adrift.toFixed(4), e2, Ks, args: [0.98 * Vn, e1, Vn, e2, r * Vn, e3, -0.98 * Vn, -e1, -Vn, -e2, -r * Vn, -e3, 0.5, 0.5, 0, 0, 0] };
      };
      const dy = dirInfo(hh, b, +(sec.legsX ?? 2), I.y), dz = dirInfo(b, hh, +(sec.legsY ?? 2), I.z);   // V2 along local y (depth h), V3 along local z (depth b)
      const pickT = (v) => { const a = v.map(Math.abs); return 1 + a.indexOf(Math.max(...a)); };
      const c = coord[tag]; const dup = ++extraTag; coord[dup] = c; A.nodes.push([dup, c[0], c[1], c[2]]);
      const t2 = pickT(axes.y), t3 = pickT(axes.z), m2 = umat('Hysteretic', dy.args.map(x => +x.toPrecision(8))), m3 = umat('Hysteretic', dz.args.map(x => +x.toPrecision(8)));
      const mats = [], dirs = []; for (let k = 1; k <= 6; k++) { mats.push(k === t2 ? m2 : k === t3 ? m3 : relMat.rigid); dirs.push(k); }
      const zl = ++eTag; A.elements.push({ tag: zl, type: 'zeroLength', nodes: [tag, dup], mats, dirs, role: 'shear' });
      (A.shearSprings = A.shearSprings || []).push({ ele: zl, sec: sec.name, L: +Lc.toFixed(3), Vn2: dy.Vn, Vn3: dz.Vn, drift2: dy.drift, drift3: dz.drift,
        adrift2: dy.adrift, adrift3: dz.adrift, ni: bot, nj: tag, dup, g2: t2 - 1, g3: t3 - 1, e2: [+dy.e2.toPrecision(6), +dz.e2.toPrecision(6)], P: +(Nu / 1000).toFixed(1) });
      return dup;
    };
    // steel panel zone (scissors model with the Krawinkler / Gupta trilinear backbone) at a beam end framing into a steel I-column
    const pzNode = (tag, axes, beamSec) => {
      const c = coord[tag];
      const col = M.frames.find(fr => fr.kind === 'Column' && [fr.i, fr.j].some(id => V.len(V.sub(P(id), c)) < 1e-3));
      const cs = col && M.frameSections.find(x => x.name === col.sec);
      if (!cs || cs.shape !== 'ISteel' || beamSec.shape !== 'ISteel') { warnOnce('pz', 'Panel zones apply only to ISteel beams framing into ISteel columns; other ends are ignored.'); return tag; }
      const cm = getMat(cs.mat), mm = 1e-3, Fy = (cm.fy || 250) * MPA, Es = (cm.E || 200000) * MPA, Gs = Es / (2 * (1 + (cm.nu ?? 0.3)));
      const dc = cs.d * mm, tp = (cs.tw + (+beamSec.tdp || 0)) * mm, bcf = cs.bf * mm, tcf = cs.tf * mm, db = beamSec.d * mm;
      const Vy = 0.55 * Fy * dc * tp, gy = Fy / (Math.sqrt(3) * Gs), Ke = 0.95 * dc * tp * Gs, Vp = Vy * (1 + 3 * bcf * tcf * tcf / (db * dc * tp));
      const M1 = Vy * db, M2 = Vp * db, e3 = 100 * gy, M3 = M2 + 0.03 * Ke * db * (e3 - 4 * gy);
      const mt = umat('Hysteretic', [M1, gy, M2, 4 * gy, M3, e3, -M1, -gy, -M2, -4 * gy, -M3, -e3, 1, 1, 0, 0, 0]);
      const dup = ++extraTag; coord[dup] = c; A.nodes.push([dup, c[0], c[1], c[2]]);
      const pick = (v) => { const a = v.map(Math.abs); return 4 + a.indexOf(Math.max(...a)); }, d3 = pick(axes.z);
      const mats = [], dirs = []; for (let d = 1; d <= 6; d++) { mats.push(d === d3 ? mt : relMat.rigid); dirs.push(d); }
      A.elements.push({ tag: ++eTag, type: 'zeroLength', nodes: [tag, dup], mats, dirs, role: 'panelzone' });
      A.panelZones = A.panelZones || []; A.panelZones.push({ node: tag, My: +M1.toFixed(2), gy: +gy.toExponential(4), Vp: +Vp.toFixed(1) });
      return dup;
    };
    // bond-slip spring at a column base (B3): zeroLengthSection (local x along the column, section y / z as the column) from the support
    // node to a new node, plus rigid springs in the two transverse translations (no sliding) — the column starts at the new node
    const isSupport = (id) => { const n = M.nodes.find(q => q.id === id); return !!(n && ((n.restraint || []).some(v => v) || n.spring)); };
    const bondNode = (tag, axes, si, fid) => {
      const c = coord[tag], dup = ++extraTag; coord[dup] = c; A.nodes.push([dup, c[0], c[1], c[2]]);
      const zl = ++eTag; A.elements.push({ tag: zl, type: 'zeroLengthSection', nodes: [tag, dup], sec: si.bsTag, orient: [...axes.x.map(v => +v.toFixed(8)), ...axes.y.map(v => +v.toFixed(8))], role: 'bondslip' });
      const pickT = (v) => { const a = v.map(Math.abs); return 1 + a.indexOf(Math.max(...a)); }, dy = pickT(axes.y), dz = pickT(axes.z);
      A.elements.push({ tag: ++eTag, type: 'zeroLength', nodes: [tag, dup], mats: [relMat.rigid, relMat.rigid], dirs: [dy, dz], role: 'bondslip' });
      (A.bondSlip = A.bondSlip || []).push(Object.assign({ ele: zl, node: tag, dup, fid, sec: si.s.name, rot: [3 + dy, 3 + dz] }, si.bs));
      return dup;
    };
    const srNode = (tag, axes, sec, fid) => {
      const pts = OS.semiRigid.points(sec); if (!pts) { warnOnce('sr' + sec.name, `Section ${sec.name}: semi-rigid connection needs Rki > 0 and Mu > 0 (or three M–θ points) — the beam end stays rigid.`); return tag; }
      const a = []; pts.forEach(([t, mm]) => a.push(+mm.toPrecision(8), +t.toPrecision(8))); const neg = pts.map(([t, mm]) => [-mm, -t]).flat().map(v => +v.toPrecision(8));
      const mt = umat('Hysteretic', [...a, ...neg, 1, 1, 0, 0, 0]);
      const c = coord[tag], dup = ++extraTag; coord[dup] = c; A.nodes.push([dup, c[0], c[1], c[2]]);
      const pick = (v) => { const q = v.map(Math.abs); return 4 + q.indexOf(Math.max(...q)); }, d3 = pick(axes.z);
      const mats = [], dirs = []; for (let d = 1; d <= 6; d++) { mats.push(d === d3 ? mt : relMat.rigid); dirs.push(d); }
      const zl = ++eTag; A.elements.push({ tag: zl, type: 'zeroLength', nodes: [tag, dup], mats, dirs, role: 'semirigid' });
      (A.semiRigid = A.semiRigid || []).push({ ele: zl, node: tag, fid, sec: sec.name, model: sec.srModel || 'power', pts: pts.map(([t, mm]) => [+t.toPrecision(5), +mm.toFixed(2)]) });
      return dup;
    };
    const gussetNode = (tag, axes, sec, si, fid, end) => {
      const g = OS.gusset(sec, si.mat); if (!g) { warnOnce('gus' + sec.name, `Section ${sec.name}: gusset spring needs the plate thickness and Lavg — brace ends stay rigid.`); return tag; }
      const mt = umat('Steel01', [+g.Mp.toPrecision(8), +g.K.toPrecision(8), 0.01]);
      const c = coord[tag], dup = ++extraTag; coord[dup] = c; A.nodes.push([dup, c[0], c[1], c[2]]);
      const mats = [], dirs = []; for (let d = 1; d <= 6; d++) { mats.push(d === 5 ? mt : relMat.rigid); dirs.push(d); }
      const zl = ++eTag; A.elements.push({ tag: zl, type: 'zeroLength', nodes: [tag, dup], mats, dirs, orient: [...axes.x, ...axes.y].map(v => +v.toFixed(8)), role: 'gusset' });
      (A.gussets = A.gussets || []).push({ ele: zl, node: tag, fid, end, sec: sec.name, tp: g.tp, Ww: +g.Ww.toFixed(1), La: g.La, K: +g.K.toFixed(1), Mp: +g.Mp.toFixed(2) });
      return dup;
    };
    const linkNode = (tag, axes, sec, si, f) => {
      const L = V.len(V.sub(P(f.j), P(f.i)));
      if (sec.cbDiag === 'ya') {   // coupling beam: same spring layout, recorded with the links (kind 'coupling')
        const q = OS.CouplingBeam(M, sec, L); if (!q || !(q.Vn > 0)) { warnOnce('cb' + sec.name, `Section ${sec.name}: coupling beam needs the diagonal bar area Avd — no shear spring added.`); return tag; }
        const mt = umat('Steel01', [+(q.over * q.Vn).toPrecision(8), +q.Ks.toPrecision(8), q.b1]);
        const c = coord[tag], dup = ++extraTag; coord[dup] = c; A.nodes.push([dup, c[0], c[1], c[2]]);
        const mats = [], dirs = []; for (let d = 1; d <= 6; d++) { mats.push(d === 2 ? mt : relMat.rigid); dirs.push(d); }
        const zl = ++eTag; A.elements.push({ tag: zl, type: 'zeroLength', nodes: [tag, dup], mats, dirs, orient: [...axes.x, ...axes.y].map(v => +v.toFixed(8)), role: 'coupling' });
        (A.ebfLinks = A.ebfLinks || []).push({ kind: 'coupling', ele: zl, node: tag, dup, fid: f.id, sec: sec.name, e: +L.toFixed(4), Vn: +q.Vn.toFixed(1), Vd: +q.Vd.toFixed(1), Vmax: +q.Vmax.toFixed(1), Vlim: +q.Vlim.toFixed(1),
          alpha: +(q.alpha * 180 / Math.PI).toFixed(2), ar: +q.ar.toFixed(2), cls: q.cls, over: q.over, uy: axes.y.map(v => +v.toFixed(8)) });
        return dup;
      }
      const k = OS.EbfLink(sec, si.mat, L); if (!k) { warnOnce('ebf', 'EBF shear links need an ISteel section; other members are ignored.'); return tag; }
      const mt = umat('Steel01', [+(k.Ry * k.Vp).toPrecision(8), +k.Ks.toPrecision(8), k.b]);
      const c = coord[tag], dup = ++extraTag; coord[dup] = c; A.nodes.push([dup, c[0], c[1], c[2]]);
      const mats = [], dirs = []; for (let d = 1; d <= 6; d++) { mats.push(d === 2 ? mt : relMat.rigid); dirs.push(d); }
      const zl = ++eTag; A.elements.push({ tag: zl, type: 'zeroLength', nodes: [tag, dup], mats, dirs, orient: [...axes.x, ...axes.y].map(v => +v.toFixed(8)), role: 'ebflink' });
      (A.ebfLinks = A.ebfLinks || []).push({ ele: zl, node: tag, dup, fid: f.id, sec: sec.name, e: +L.toFixed(4), Vp: +k.Vp.toFixed(1), Mp: +k.Mp.toFixed(1), rho: +k.rho.toFixed(3), type: k.type, gCap: +k.gCap.toFixed(4), Ry: k.Ry, uy: axes.y.map(v => +v.toFixed(8)) });
      return dup;
    };
    // RC beam-column joint without (or with few) hoops (X2): rotational spring at the beam end (scissors-type, in series with the beam),
    // strength from the joint shear strength of ASCE 41-17 §10.4.2.3: Vjn = λ·γ·√f′c·Aj (psi) = 0.083·λ·γ·√f′c·Aj (MPa, mm²),
    // γ (Table 10-12): ρ″ < 0.003: interior with / without transverse beams 12 / 10, exterior 8 / 6, knee 4; ρ″ ≥ 0.003: 20 / 15, 15 / 12, 8.
    // Aj = hc (column depth parallel to the beam) × bj, bj = min(bc, bb + hc). The beam moment at joint shear failure follows from
    // Vj = ΣMb/jd − Vcol with Vcol ≈ ΣMb/Hc:  ΣMb = Vjn / (1/jd − 1/Hc), jd = 0.875·d of the beam; an interior joint shares ΣMb between its two beams.
    // Backbone (Hysteretic, moment–joint shear angle): elastic to 0.98Mj at γ1 = Vjn/(Gc·Aj), Mj at γ1 + a, residual c·Mj at γ1 + b
    // (a, b, c = section inputs, program defaults 0.005, 0.02 rad and 0.2 — of the order of the ASCE 41 values for nonconforming joints, verify for the case).
    const jtNode = (tag, axes, beamSec, fr) => {
      const c = coord[tag], near = (id) => V.len(V.sub(P(id), c)) < 1e-3;
      const cols = M.frames.filter(o => o.kind === 'Column' && (near(o.i) || near(o.j)));
      const below = cols.find(o => { const top = P(o.i)[2] > P(o.j)[2] ? o.i : o.j; return near(top); }), above = cols.find(o => o !== below);
      const col = below || above, cs = col && M.frameSections.find(x => x.name === col.sec);
      if (!cs || cs.shape !== 'RectRC' || beamSec.shape !== 'RectRC') { warnOnce('jt', 'Joint shear springs apply only to rectangular RC beams framing into rectangular RC columns; other ends are ignored.'); return tag; }
      const bx = axes.x, beams = M.frames.filter(o => o.kind === 'Beam' && o !== fr && (near(o.i) || near(o.j)));
      const dir = (o) => { const a = P(o.i), b = P(o.j), d = V.sub(b, a), L = V.len(d) || 1; return d.map(v => v / L); };
      const inPlane = beams.filter(o => Math.abs(V.dot(dir(o), bx)) > 0.9).length, transverse = beams.filter(o => Math.abs(V.dot(dir(o), bx)) < 0.1).length;
      const rho = +(beamSec.jRho ?? 0), conf = rho >= 0.003, interior = inPlane >= 1, withT = interior ? transverse >= 2 : transverse >= 1;
      const type = !above && !interior ? 'knee' : interior ? 'interior' : 'exterior';
      const gamma = type === 'knee' ? (conf ? 8 : 4) : type === 'interior' ? (conf ? (withT ? 20 : 15) : (withT ? 12 : 10)) : (conf ? (withT ? 15 : 12) : (withT ? 8 : 6));
      const cax = OS.frameAxes(P(col.i), P(col.j), col.kind, col.angle), alongH = Math.abs(V.dot(cax.y, bx)) >= Math.abs(V.dot(cax.z, bx));
      const hc = alongH ? +cs.h : +cs.b, bc = alongH ? +cs.b : +cs.h, bj = Math.min(bc, +beamSec.b + hc), Aj = hc * bj;
      const cm = getMat(cs.mat), fc = +cm.fc || 30, Vjn = 0.083 * gamma * Math.sqrt(fc) * Aj / 1000;   // kN
      const dB = (+beamSec.h) - (+beamSec.cover || 40) - (+beamSec.tie || 10) - (+beamSec.dia || 19) / 2, jd = 0.875 * dB / 1000;
      const Lcol = (o) => o ? V.len(V.sub(P(o.j), P(o.i))) : 0, Hc = above && below ? (Lcol(above) + Lcol(below)) / 2 : Lcol(col);
      const sumMb = Vjn / Math.max(1e-6, 1 / jd - (Hc > jd ? 1 / Hc : 0)), Mj = interior ? sumMb / 2 : sumMb;
      const G = (+cm.E || 4700 * Math.sqrt(fc)) * MPA / 2.4, g1 = Math.max(1e-5, Vjn / (G * Aj * 1e-6));
      const a = +(beamSec.jA ?? 0.005), b = Math.max(a * 1.05 + 1e-4, +(beamSec.jB ?? 0.02)), r = +(beamSec.jC ?? 0.2);
      const mt = umat('Hysteretic', [0.98 * Mj, g1, Mj, g1 + a, r * Mj, g1 + b, -0.98 * Mj, -g1, -Mj, -g1 - a, -r * Mj, -g1 - b, 0.5, 0.25, 0, 0, 0].map(x => +(+x).toPrecision(8)));
      const dup = ++extraTag; coord[dup] = c; A.nodes.push([dup, c[0], c[1], c[2]]);
      const pick = (v) => { const q = v.map(Math.abs); return 4 + q.indexOf(Math.max(...q)); }, d3 = pick(axes.z);
      const mats = [], dirs = []; for (let d = 1; d <= 6; d++) { mats.push(d === d3 ? mt : relMat.rigid); dirs.push(d); }
      const zl = ++eTag; A.elements.push({ tag: zl, type: 'zeroLength', nodes: [tag, dup], mats, dirs, role: 'joint' });
      (A.jointSprings = A.jointSprings || []).push({ ele: zl, node: tag, dup, fid: fr.id, col: col.id, type, withT, conf, gamma, Aj: Math.round(Aj), fc, Vjn: +Vjn.toFixed(1),
        Mj: +Mj.toFixed(1), g1: +g1.toExponential(3), gFail: +(g1 + a).toPrecision(4), gRes: +(g1 + b).toPrecision(4), dof: d3 });
      return dup;
    };
    const gravityVecLoad = (dir, w) => dir === 'X' ? [w, 0, 0] : dir === 'Y' ? [0, w, 0] : dir === 'Z' ? [0, 0, w] : [0, 0, -w];
    { const we = OS.wallEdgeColumns(M); if (we.length) warnings.push(`${we.length} column(s) stand on wall edges with Hinge / Elastic behaviour: their axial force stays elastic, so they resist the wall overturning without limit (pushover base shear keeps rising). Use a Fiber section for these boundary columns, or leave them out where the wall boundary zone already models them (Analyze › Check Model selects them).`); }
    const frameEleOf = {};
    M.frames.forEach(f => {
      const segs = frameSegs[f.id]; if (!segs) return;
      const si = frameSection(f.sec); if (!si) return;
      const axes = OS.frameAxes(P(f.i), P(f.j), f.kind, f.angle);
      const isCol = Math.abs(axes.x[2]) > 0.999;
      let transf = { type: (S.pdelta && (isCol || f.kind === 'Column')) ? 'PDelta' : 'Linear', vecxz: axes.vecxz.map(v => +v.toFixed(8)) };
      frameEleOf[f.id] = [];
      let segList = segs;
      if (si.s.buckle === 'ya' && si.fiberTag && segs.length === 1) {
        // buckling brace: n sub-elements, initial sinusoidal camber L/impRatio in local y, corotational transformation
        const nS = Math.max(2, Math.round(+si.s.nSub || 4)), pa = coord[segs[0].i], pb = coord[segs[0].j], Lb = V.len(V.sub(pb, pa)), d0 = Lb / (+si.s.impRatio || 500);
        const chain = [segs[0].i];
        const cam = si.s.gusset === 'ya' ? axes.z : axes.y;   // with gusset springs the brace buckles out of the frame plane
        for (let q = 1; q < nS; q++) { const x = q / nS, pt = [0, 1, 2].map(i => pa[i] + x * (pb[i] - pa[i]) + cam[i] * d0 * Math.sin(Math.PI * x)); chain.push(node(pt[0], pt[1], pt[2])); }
        chain.push(segs[0].j); segList = chain.slice(0, -1).map((t, q) => ({ i: t, j: chain[q + 1] }));
        transf = Object.assign({}, transf, { type: 'Corotational' });
      }
      segList.forEach((sg, k) => {
        let ni = sg.i, nj = sg.j;
        if (k === 0 && f.rel && f.rel.i.some(v => v)) ni = releaseNode(ni, axes, f.rel.i);
        if (k === segList.length - 1 && f.rel && f.rel.j.some(v => v)) nj = releaseNode(nj, axes, f.rel.j);
        const s0 = si.s, endI = k === 0, endJ = k === segList.length - 1;
        // concentrated (lumped) plastic hinges: zeroLength with the hinge material on the local M3/M2 rotations
        let hzI = null, hzJ = null;
        if (si.bsTag && isCol) { if (endI && isSupport(f.i)) ni = bondNode(ni, axes, si, f.id); if (endJ && isSupport(f.j)) nj = bondNode(nj, axes, si, f.id); }
        else if (s0.bondSlip === 'ya' && endI && !si.bsTag) warnOnce('bs', 'Bond-slip springs need RC sections with Fiber behavior on vertical columns; other members are ignored.');
        if ((s0.ebfLink === 'ya' || s0.cbDiag === 'ya') && f.kind === 'Beam' && endI) ni = linkNode(ni, axes, s0, si, f);
        if (s0.gusset === 'ya' && s0.buckle === 'ya' && si.fiberTag) { if (endI) ni = gussetNode(ni, axes, s0, si, f.id, 'i'); if (endJ) nj = gussetNode(nj, axes, s0, si, f.id, 'j'); }
        if (s0.pz === 'ya' && f.kind === 'Beam') { if (endI) ni = pzNode(ni, axes, s0); if (endJ) nj = pzNode(nj, axes, s0); }
        else if (s0.semiRigid === 'ya' && f.kind === 'Beam') { if (endI) ni = srNode(ni, axes, s0, f.id); if (endJ) nj = srNode(nj, axes, s0, f.id); }
        else if (s0.jointSpring === 'ya' && f.kind === 'Beam') { if (endI) ni = jtNode(ni, axes, s0, f); if (endJ) nj = jtNode(nj, axes, s0, f); }
        if (endJ && s0.shearSpring === 'ya' && s0.shape === 'RectRC' && isCol && s0.behavior !== 'Truss') { nj = shearNode(nj, axes, s0, si, V.len(V.sub(P(f.j), P(f.i))), segs[0].i); A.shearSprings[A.shearSprings.length - 1].fid = f.id; }
        else if (endJ && s0.shearSpring === 'ya' && !(s0.shape === 'RectRC' && isCol)) warnOnce('shsp', 'Shear springs are made only for vertical columns with rectangular RC sections.');
        if (!si.fiberTag && s0.behavior === 'Hinge') {
          if (endI && s0.hingeEnds !== 'j') { hzI = hingeNode(ni, axes, s0); ni = hzI.node; }
          if (endJ && s0.hingeEnds !== 'i') { hzJ = hingeNode(nj, axes, s0); nj = hzJ.node; }
        }
        const tag = ++eTag;
        const L = V.len(V.sub(coord[sg.j], coord[sg.i]));
        const ac = OS.Hinge ? OS.Hinge.criteria(s0, M, f.kind) : null;
        if (s0.behavior === 'Truss') {
          if (s0.brb === 'ya') {
            // buckling-restrained brace (B5): yielding core area Asc, stiffness modification factor KF (elastic connection / transition
            // segments stiffer than the core: Keff = KF·E·Asc/L), core material = the section steel; core strain ≈ axial strain × L/Lysc
            const Asc = (+s0.brbAsc || si.A * 1e6) * 1e-6, KF = +s0.brbKF || 1.4, mt = Object.assign({}, si.mat, { name: `${si.mat.name}~BRB${KF}`, E: (+si.mat.E || 200000) * KF });
            A.elements.push({ tag, type: 'corotTruss', nodes: [ni, nj], A: +Asc.toFixed(8), mat: steelMat(mt) });
            (A.brbs = A.brbs || []).push({ ele: tag, fid: f.id, sec: s0.name, Asc: +(Asc * 1e6).toFixed(0), KF, L: +L.toFixed(3), Lc: +(+(s0.brbLc ?? 0.7) * L).toFixed(3), fy: +si.mat.fy || 0, Es: +si.mat.E || 200000,
              Ry: +(s0.brbRy || 1), omega: +s0.brbOmega || null, beta: +s0.brbBeta || null, ni, nj, ux: V.norm(V.sub(coord[nj], coord[ni])).map(v => +v.toFixed(8)) });
          } else
          A.elements.push({ tag, type: 'corotTruss', nodes: [ni, nj], A: +si.A.toFixed(8), mat: steelMat(si.mat) });
        } else if (si.fiberTag) {
          const disp = s0.elem === 'disp';
          if (si.elTag && !disp) A.elements.push({ tag, type: 'forceBeamColumn', nodes: [ni, nj], sec: si.fiberTag, np: 6, integ: 'HingeRadau', lp: si.lp, secE: si.elTag, transf });
          else A.elements.push({ tag, type: disp ? 'dispBeamColumn' : 'forceBeamColumn', nodes: [ni, nj], sec: si.fiberTag, np: S.intPts || 5, transf });
          if (!disp && ac) { if (endI) A.hinges.push({ ele: tag, end: 'i', kind: 'fiber', ac }); if (endJ) A.hinges.push({ ele: tag, end: 'j', kind: 'fiber', ac }); }
          if (disp && ac && endI) warnOnce('disp', 'dispBeamColumn has no plasticDeformation response: hinge states (IO/LS/CP) are computed only for forceBeamColumn and lumped hinges.');
        }
        else A.elements.push({ tag, type: 'elasticBeamColumn', nodes: [ni, nj], A: si.el.A, E: si.E, G: si.G, J: si.el.J, Iy: si.el.Iy, Iz: si.el.Iz, transf });
        [[hzI, 'i'], [hzJ, 'j']].forEach(([hz, end]) => { if (hz) A.hinges.push({ ele: tag, end, kind: 'lumped', zl: hz.zl, idx: hz.idx, K0: hz.K0, ac: ac || { IO: 0.01, LS: 0.02, CP: 0.03, a: 0.03, b: 0.05 } }); });
        A.frames.push({ tag, fid: f.id, seg: k, i: sg.i, j: sg.j, sec: f.sec, kind: f.kind, L: +L.toFixed(5), axes: { x: axes.x, y: axes.y, z: axes.z } });
        frameEleOf[f.id].push({ tag, L, axes });
        // self weight
        const wsw = si.gamma * si.A; // kN/m (gross area)
        if (wsw > 0) {
          if (ms.selfWeight) { addMass(sg.i, wsw * L / 2 / g); addMass(sg.j, wsw * L / 2 / g); }
          swPats.forEach(p => {
            const wv = [0, 0, -wsw * p.sw];
            pat(p.name).ele.push([tag, V.dot(wv, axes.y), V.dot(wv, axes.z), V.dot(wv, axes.x)]);
          });
        }
      });
    });
    const applyFrameLoad = (fid, pname, wvec) => {
      (frameEleOf[fid] || []).forEach(e => {
        pat(pname).ele.push([e.tag, V.dot(wvec, e.axes.y), V.dot(wvec, e.axes.z), V.dot(wvec, e.axes.x)]);
        if (massPatSF[pname] && wvec[2] < 0) {
          const seg = A.frames.find(fr => fr.tag === e.tag);
          addMass(seg.i, -wvec[2] * e.L / 2 * massPatSF[pname] / g); addMass(seg.j, -wvec[2] * e.L / 2 * massPatSF[pname] / g);
        }
      });
    };
    M.loads.frame.forEach(l => applyFrameLoad(l.frame, l.pat, gravityVecLoad(l.dir, +l.w)));

    // ---------- shells: elements, self weight, area loads ----------
    const gravOnEle = (fr, w, isSelf, pname) => { // uniform gravity w (kN/m) on one analysis frame element
      const ax = fr.axes, L = fr.L;
      const push = (pn, ww) => { const wv = [0, 0, -ww]; pat(pn).ele.push([fr.tag, V.dot(wv, ax.y), V.dot(wv, ax.z), V.dot(wv, ax.x)]); };
      if (isSelf) { if (ms.selfWeight) { addMass(fr.i, w * L / 2 / g); addMass(fr.j, w * L / 2 / g); } swPats.forEach(sp => push(sp.name, w * sp.sw)); }
      else { push(pname, w); if (massPatSF[pname]) { addMass(fr.i, w * L / 2 * massPatSF[pname] / g); addMass(fr.j, w * L / 2 * massPatSF[pname] / g); } }
    };
    const edgeCache = (info, k) => {
      info.ec = info.ec || {}; if (info.ec[k]) return info.ec[k];
      const a = info.p[k], b = info.p[(k + 1) % info.p.length];
      const els = A.frames.filter(fr => onSeg(coord[fr.i], a, b) && onSeg(coord[fr.j], a, b)).map(fr => { const t0 = tOn(coord[fr.i], a, b), t1 = tOn(coord[fr.j], a, b); return { fr, ta: Math.min(t0, t1), tb: Math.max(t0, t1) }; });
      const nodesOn = A.nodes.filter(([t]) => t < 100000 && connectedTag(t) && onSeg(coord[t], a, b)).map(([t]) => [tOn(coord[t], a, b), t]).sort((x, y) => x[0] - y[0]);
      return (info.ec[k] = { els, nodesOn });
    };
    const connSet = new Set(); const connectedTag = (t) => { if (!connSet.size) A.elements.forEach(e => e.nodes.forEach(n => connSet.add(n))); return connSet.has(t) || info0Corner.has(t); };
    const info0Corner = new Set(Object.values(areaInfo).flatMap(i => i.corners));
    const distributeMembrane = (info, q, isSelf, pname) => {
      info.p.forEach((a, k) => {
        const tr = info.trib[k]; if (!tr || tr.L < 1e-9) return;
        const { els, nodesOn } = edgeCache(info, k); const acc = els.map(() => 0);
        for (let kb = 0; kb < tr.nb; kb++) {
          const W = q * tr.bins[kb]; if (!(W > 0)) continue;
          const tc = (kb + 0.5) / tr.nb, ie = els.findIndex(e => tc >= e.ta - 1e-9 && tc <= e.tb + 1e-9);
          if (ie >= 0) { acc[ie] += W; continue; }
          let lo = null, hi = null; for (const nd of nodesOn) { if (nd[0] <= tc) lo = nd; if (nd[0] >= tc && !hi) hi = nd; }
          lo = lo || hi; hi = hi || lo; if (!lo) continue;
          const span = hi[0] - lo[0], f = span > 1e-9 ? (tc - lo[0]) / span : 0.5;
          weightAt(lo[1], W * (1 - f), isSelf, pname); weightAt(hi[1], W * f, isSelf, pname);
        }
        els.forEach((e, i) => { if (acc[i] > 0) gravOnEle(e.fr, acc[i] / ((e.tb - e.ta) * tr.L), isSelf, pname); });
      });
    };
    const wink = {};   // Winkler springs per mesh joint (D4)
    M.areas.forEach(ar => {
      const info = areaInfo[ar.id]; if (!info || info.skip) return;
      if (info.si.mvlem) {
        const si = info.si, n = si.m, w = info.Lw / n, nb = Math.max(1, Math.round(si.bFrac * n));
        const rho = Array.from({ length: n }, (_, k) => (k < nb || k >= n - nb) ? si.rhoB : si.rhoW);
        const matC = rho.map((_, k) => (k < nb || k >= n - nb) ? si.mCb : si.mC), matS = rho.map(() => si.mS);
        const sh = si.sfi ? null : umat('Elastic', [si.G * si.t * info.Lw]); // shear spring G·Aw (as in the MVLEM examples); SFI: shear from the FSAM panels
        // vertical subdivision of the story panel: nv stacked MVLEM_3D elements (0 = auto: element height ≈ macro-fiber width → square mesh)
        const nv = Math.max(1, Math.min(20, +si.s.nv > 0 ? Math.round(+si.s.nv) : Math.round(info.hw / w) || 1));
        const [bl, br, tr, tl] = info.order, lerp = (a, b, t) => coord[a].map((x, i) => x + (coord[b][i] - x) * t);
        const Ls = [bl], Rs = [br]; for (let j = 1; j < nv; j++) { Ls.push(node(...lerp(bl, tl, j / nv))); Rs.push(node(...lerp(br, tr, j / nv))); } Ls.push(tl); Rs.push(tr);
        const qsw = si.gamma * si.t;
        for (let j = 0; j < nv; j++) {
          const tag = ++eTag, nodes = [Ls[j], Rs[j], Rs[j + 1], Ls[j + 1]], hj = info.hw / nv;
          if (si.sfi) A.elements.push({ tag, type: 'SFI_MVLEM_3D', nodes, m: n, thick: rho.map(() => si.t), width: rho.map(() => +w.toFixed(6)), mats: rho.map((_, k) => (k < nb || k >= n - nb) ? si.fsamB : si.fsamW), c: 0.4 });
          else A.elements.push({ tag, type: 'MVLEM_3D', nodes, m: n, thick: rho.map(() => si.t), width: rho.map(() => +w.toFixed(6)), rho, matC, matS, matSh: sh, c: 0.4 });
          A.mvlem.push({ tag, aid: ar.id, nodes, m: n, L: +info.Lw.toFixed(4), h: +hj.toFixed(4), t: si.t, ecr: si.ft / si.E, ey: si.fy / si.Es, sfi: !!si.sfi });
          if (qsw > 0) nodes.forEach(t => weightAt(t, qsw * info.Lw * hj / 4, true));
        }
        return;
      }
      if (info.si.infill) {
        const si = info.si, S_ = info.strut, w = S_.w, o = info.sorder; if (!(w > 0)) { warnings.push(`Infill ${ar.id}: strut width 0 (openings) — panel omitted.`); return; }
        const pairs = S_.hp < 1 ? [[o[0], info.topR], [o[1], info.topL]] : [[o[0], o[2]], [o[1], o[3]]];
        const r4 = v => +(+v).toFixed(4);
        pairs.forEach(([ni, nj]) => { const tag = ++eTag;
          A.elements.push({ tag, type: 'Truss', nodes: [ni, nj], A: +(w * si.t).toFixed(6), mat: info.matTag || si.matTag });
          A.infills.push({ tag, aid: ar.id, i: ni, j: nj, L: r4(S_.rinf), em: si.em, eu: si.eu, w: r4(w), a0: r4(S_.a0), lam: r4(S_.lam), rf: r4(S_.rf), aw: r4(S_.aw), Linf: r4(S_.Linf), hinf: r4(S_.hinf), hcol: r4(S_.hcol), th: r4(S_.th * 180 / Math.PI), t: si.t, Fc: r4(S_.Fc), Fs: isFinite(S_.Fs) ? r4(S_.Fs) : null, F: r4(S_.F), hp: S_.hp, col: S_.col }); });
        return;
      }
      const si = info.si, qsw = si.gamma * si.t;
      if (info.membrane) { A.shells.push({ tag: null, aid: ar.id, nodes: info.corners, kind: ar.kind, membrane: true });
        if (info.semiCells) {
          if (!si.dTag) { si.dTag = ++sTag; A.sections.push({ tag: si.dTag, name: si.s.name + '_diaphragm', type: 'ElasticMembranePlateSection', args: [+(si.mat.E * MPA * (+(si.s.dMod ?? 1))).toPrecision(8), si.nu, si.t, 0, 0.01] }); }
          info.semiCells.forEach(ns => { const tag = ++eTag; A.elements.push({ tag, type: ns.length === 3 ? 'ShellDKGT' : 'ShellMITC4', nodes: ns, sec: si.dTag, role: 'diaphragm' }); });
          (A.semiDiaphragms = A.semiDiaphragms || []).push({ aid: ar.id, story: info.semiStory, n: info.semiCells.length, E: +(si.mat.E * (+(si.s.dMod ?? 1))).toFixed(0), t: si.t });
        }
        return; }
      info.eles = [];
      info.cells.forEach(ns => {
        const tag = ++eTag, tri = ns.length === 3;
        let secTag = si.tag;
        if (si.tagBE && info.corners) { // wall boundary zone: cell centroid within bFrac·Lw of either end of the wall base
          const cz = info.corners.map(t => coord[t]), zmin = Math.min(...cz.map(c => c[2])), base = cz.filter(c => c[2] < zmin + 1e-6);
          if (base.length >= 2) { const p0 = base[0], p1 = base[base.length - 1], ax = V.sub(p1, p0), Lw = V.len(ax), u = V.mul(ax, 1 / Lw);
            const cen = ns.map(t => coord[t]).reduce((q, c) => q.map((x, i) => x + c[i] / ns.length), [0, 0, 0]), xi = V.dot(V.sub(cen, p0), u);
            if (xi < si.bFrac * Lw || xi > (1 - si.bFrac) * Lw) secTag = si.tagBE; }
        }
        A.elements.push({ tag, type: tri ? 'ShellDKGT' : si.ele, nodes: ns, sec: secTag });
        const c = ns.map(t => coord[t]);
        const area = tri ? 0.5 * V.len(V.cross(V.sub(c[1], c[0]), V.sub(c[2], c[0]))) : 0.5 * V.len(V.cross(V.sub(c[2], c[0]), V.sub(c[3], c[1])));
        A.shells.push({ tag, aid: ar.id, nodes: ns, kind: ar.kind, t: si.t, E: si.E, nu: si.nu, ft: si.ft, fc: si.fc, layered: si.layered, fy: si.fy, Es: si.Es, Le: +Math.sqrt(area).toFixed(4) });
        info.eles.push({ tag, ns, area });
        if (qsw > 0) ns.forEach(t => weightAt(t, qsw * area / ns.length, true));
        if (+si.s.ks > 0 && ar.kind === 'Slab') ns.forEach(t => { const w = wink[t] || (wink[t] = { a: 0, ks: +si.s.ks, nt: si.s.ksNoTension === 'ya', hr: +(si.s.ksHr ?? 0.5), aid: ar.id }); w.a += area / ns.length; });
      });
    });
    // Winkler foundation (D4): a mat / slab section with subgrade modulus ks (kN/m³) gets a vertical spring k = ks·(tributary area) at every mesh joint
    // (ENT = no tension when uplift is allowed, else Elastic) plus horizontal springs hr·k in X and Y (program default hr = 0.5 — set from the soil data)
    // to a fixed ground joint; the soil pressure is q = k·(−uz)/A (0 in uplift for ENT)
    Object.entries(wink).forEach(([t, w]) => {
      const c = coord[t], g = ++extraTag; coord[g] = c; A.nodes.push([g, c[0], c[1], c[2]]); A.fix.push([g, 1, 1, 1, 1, 1, 1]); A.baseNodes.push(g);
      const kv = w.ks * w.a, mv = umat(w.nt ? 'ENT' : 'Elastic', [+kv.toPrecision(8)]), mats = [mv], dirs = [3];
      if (w.hr > 0) { const mh = umat('Elastic', [+(w.hr * kv).toPrecision(8)]); mats.push(mh, mh); dirs.push(1, 2); }
      const zl = ++eTag; A.elements.push({ tag: zl, type: 'zeroLength', nodes: [g, +t], mats, dirs, role: 'winkler' });
      (A.winkler = A.winkler || []).push({ ele: zl, node: +t, a: +w.a.toFixed(5), ks: w.ks, k: +kv.toFixed(3), nt: w.nt, aid: w.aid });
    });
    Object.values(areaInfo).forEach(info => { const qsw = info.si.gamma * info.si.t; if (info.membrane && qsw > 0) distributeMembrane(info, qsw, true); });
    M.loads.area.forEach(l => {
      const info = areaInfo[l.area]; if (!info) return;
      if (info.skip || info.si.infill || info.si.mvlem) { warnOnce('infload', 'Area loads on infill/MVLEM walls are ignored (these elements take no surface load); apply line loads on the beams.'); return; }
      if (info.membrane) { distributeMembrane(info, +l.q, false, l.pat); return; }
      info.eles.forEach(e => e.ns.forEach(t => weightAt(t, (+l.q) * e.area / e.ns.length, false, l.pat)));
    });
    // material & section verification data for the runner (same protocols as the JS previews)
    A.matTests = M.materials.filter(m => { const d = OS.Mat.uniax(m); return d && !d.rate; }).map(m => { const p = m.proto || OS.Mat.defaultProto(m); return { name: m.name, tag: concreteMat(m, 1), raw: m.type === 'Uniaxial', mode: p.mode, A: p.A, n: p.n, pos: p.pos, neg: p.neg }; });
    A.secTests = M.frameSections.filter(s => s.behavior === 'Fiber').map(s => { const si = frameSection(s.name); const d = (s.h || s.d || s.D || 400) / 1000; return si && si.fiberTag ? { name: s.name, tag: si.fiberTag, P: +(s.testP || 0), phi: +(s.testPhi || +(0.05 / d).toFixed(4)), mode: 'full', n: 3 } : null; }).filter(Boolean);
    // monitoring points (laboratory instruments): joint displacement / rotation, LVDT between two joints, load cell (sum of reactions),
    // element end force (local), fiber strain / stress at an end section of a fiber element
    A.monitors = (M.monitors || []).map(mo => { const ty = mo.type || 'disp', o = { name: mo.name, type: ty, dof: mo.dof || 'X' };
      if (ty === 'disp' || ty === 'rot') o.tag = mNode[mo.node];
      else if (ty === 'lvdt') { o.tag = mNode[mo.node]; o.tag2 = mNode[mo.node2]; if (o.tag && o.tag2) { const a = coord[o.tag], b = coord[o.tag2], d = [0, 1, 2].map(i => b[i] - a[i]), L = Math.hypot(...d) || 1; o.e = mo.dof === 'axis' ? d.map(v => v / L) : [mo.dof === 'X' ? 1 : 0, mo.dof === 'Y' ? 1 : 0, mo.dof === 'Z' ? 1 : 0]; o.L0 = +L.toFixed(6); } }
      else if (ty === 'loadcell') { o.tags = (mo.nodes || [mo.node]).map(id => mNode[id]).filter(Boolean); o.tag = o.tags[0]; }
      else if (ty === 'force' || ty === 'strain') { const segs = A.frames.filter(f => f.fid === mo.frame).sort((p_, q_) => p_.seg - q_.seg), fe = mo.end === 'j' ? segs[segs.length - 1] : segs[0];
        if (fe) { o.ele = fe.tag; o.end = mo.end || 'i'; const el = A.elements.find(e => e.tag === fe.tag); o.np = el && el.np ? el.np : 5; o.comp = mo.comp || 'M3'; o.y = (+mo.y || 0) / 1000; o.z = (+mo.z || 0) / 1000; o.tag = o.ele; } }
      return o; }).filter(mo => mo.tag);
    M.loads.nodal.forEach(l => {
      const t = mNode[l.node]; if (!t) return;
      addNodal(l.pat, t, l.F.map(Number));
      if (massPatSF[l.pat] && +l.F[2] < 0) addMass(t, -l.F[2] * massPatSF[l.pat] / g);
    });

    // ---------- links / springs ----------
    const linkMats = (lp) => {
      const mats = [], dirs = [];
      lp.dofs.forEach((d, k) => {
        if (!d.on) return;
        let t;
        if (d.type === 'Material') { const mm = M.materials.find(x => x.name === d.mat); if (!mm) { warnings.push(`Link ${lp.name}: material ${d.mat} not found.`); return; } t = steelMat(mm); }
        else if (d.type === 'Bilinear') t = umat('Steel01', [+d.fy, +d.k, +d.b || 0.01]);
        else if (d.type === 'ElasticPP') t = umat('ElasticPP', [+d.k, (+d.fy) / (+d.k)]);
        else if (d.type === 'Gap') t = umat('ElasticPPGap', [+d.k, -(+d.fy || 1e10), -(+d.gap || 0)]);
        else if (d.type === 'CompressionOnly') t = umat('ENT', [+d.k]);
        // soil springs (B4): PySimple1 soilType pult Y50 Cd c · QzSimple1 qzType qult Z50 suction c · TzSimple1 tzType tult z50 c (c = 0, damping from the analysis)
        else if (/^(Py|Qz|Tz)Simple1$/.test(d.type)) {
          const ty = (+d.soil === 2) ? 2 : 1, ult = +d.ult, y50 = +d.y50;
          if (!(ult > 0 && y50 > 0)) { warnings.push(`Link ${lp.name}: ${d.type} needs ult > 0 and y50 / z50 > 0 — DOF ignored.`); return; }
          t = d.type === 'PySimple1' ? umat('PySimple1', [ty, ult, y50, +(d.cd ?? 0.3) || 0, 0]) : d.type === 'QzSimple1' ? umat('QzSimple1', [ty, ult, y50, Math.min(0.1, Math.max(0, +d.cd || 0)), 0]) : umat('TzSimple1', [ty, ult, y50, 0]);
        }
        else t = umat('Elastic', [+d.k]);
        mats.push(t); dirs.push(k + 1);
      });
      return { mats, dirs };
    };
    // isolators & impact: dedicated OpenSees elements instead of per-DOF springs
    let frn = 0;
    const special = (lp, a, b) => {
      const k = lp.kind || 'DOF', tag = ++eTag;
      if (k === 'Elastomeric' || k === 'FPS') {
        const P = k === 'FPS' ? umat('ENT', [+lp.kv || 1e7]) : umat('Elastic', [+lp.kv || 1e7]);
        const T = umat('Elastic', [+lp.kt || 1e3]), R = umat('Elastic', [+lp.kr || 1e3]);
        const orient = [0, 0, 1, 1, 0, 0]; // local x = vertical (axial), local y = global X
        if (k === 'Elastomeric') A.elements.push({ tag, type: 'elastomericBearingPlasticity', nodes: [a, b], args: [+lp.kInit, +lp.qd, +lp.alpha1, +(lp.alpha2 || 0), +(lp.mu || 0)], P, T, My: R, Mz: R, orient, role: 'link' });
        else { const ft = ++frn; A.friction.push({ tag: ft, type: 'Coulomb', args: [+lp.muF] }); A.elements.push({ tag, type: 'singleFPBearing', nodes: [a, b], args: [ft, +lp.Reff, +lp.kInit], P, T, My: R, Mz: R, orient, role: 'link' }); }
        return tag;
      }
      if (k === 'Impact') { // ImpactMaterial: compression-only, δy and gap entered positive, passed negative
        const mt = umat('ImpactMaterial', [+lp.K1, +lp.K2, -Math.abs(+lp.dy), -Math.abs(+lp.gap)]);
        const L = V.len(V.sub(coord[b], coord[a]));
        A.elements.push({ tag, type: L < 1e-6 ? 'zeroLength' : 'twoNodeLink', nodes: [a, b], mats: [mt], dirs: [+lp.dir || 1], role: 'link' });
        return tag;
      }
      return null;
    };
    M.nodes.forEach(n => {
      if (n.spring) {
        const lp = M.links.find(l => l.name === n.spring); if (!lp) return;
        const c = coord[mNode[n.id]], gtag = ++extraTag;
        coord[gtag] = c; A.nodes.push([gtag, c[0], c[1], c[2]]); A.fix.push([gtag, 1, 1, 1, 1, 1, 1]);
        let tag = special(lp, gtag, mNode[n.id]);
        if (tag == null) {
          const { mats, dirs } = linkMats(lp);
          if (!mats.length) return;
          tag = ++eTag;
          A.elements.push({ tag, type: 'zeroLength', nodes: [gtag, mNode[n.id]], mats, dirs, role: 'spring' });
        }
        A.links.push({ tag, nodes: [gtag, mNode[n.id]], prop: lp.name, kind: 'spring' });
        A.baseNodes.push(gtag);
      }
      if (n.restraint && n.restraint.some(v => v)) { A.fix.push([mNode[n.id], ...n.restraint.map(v => v ? 1 : 0)]); A.baseNodes.push(mNode[n.id]); }
    });
    const fixedTags = new Set(A.fix.map(f => f[0]));
    Object.entries(meshFix).forEach(([t, r]) => { t = +t; if (fixedTags.has(t)) return; A.fix.push([t, ...r]); A.baseNodes.push(t); fixedTags.add(t); });
    M.linkEls.forEach(le => {
      const lp = M.links.find(l => l.name === le.prop); if (!lp) return;
      const a = mNode[le.i], b = mNode[le.j];
      const st_ = special(lp, a, b); if (st_ != null) { A.links.push({ tag: st_, nodes: [a, b], prop: lp.name, kind: 'link', lid: le.id }); return; }
      const { mats, dirs } = linkMats(lp);
      const tag = ++eTag, L = V.len(V.sub(coord[b], coord[a]));
      if (L < 1e-6) A.elements.push({ tag, type: 'zeroLength', nodes: [a, b], mats, dirs, role: 'link' });
      else A.elements.push({ tag, type: 'twoNodeLink', nodes: [a, b], mats, dirs, role: 'link' });
      A.links.push({ tag, nodes: [a, b], prop: lp.name, kind: 'link', lid: le.id });
    });

    // ---------- stories & diaphragms ----------
    const connected = new Set();
    A.elements.forEach(e => e.nodes.forEach(t => connected.add(t)));
    const stories = M.stories.slice().sort((a, b) => a.elev - b.elev);
    let masterTag = 200000;
    stories.forEach((st, k) => {
      const tags = A.nodes.filter(r => Math.abs(r[3] - st.elev) < 1e-3 && r[0] < 100000 && connected.has(r[0])).map(r => r[0]);
      const rec = { name: st.name, z: st.elev, nodes: tags, master: null };
      if (k > 0 && M.diaphragms[st.name] && M.diaphragms[st.name] !== 'semi' && tags.length > 1) {
        const fixed = new Set(A.fix.map(f => f[0]));
        const slaves = tags.filter(t => !fixed.has(t));
        let mx = 0, my = 0, mt = 0;
        slaves.forEach(t => { const m = A.masses[t] || 0; mx += m * coord[t][0]; my += m * coord[t][1]; mt += m; });
        if (mt <= 0) { slaves.forEach(t => { mx += coord[t][0]; my += coord[t][1]; }); mt = slaves.length; }
        const mtag = ++masterTag;
        A.nodes.push([mtag, +(mx / mt).toFixed(6), +(my / mt).toFixed(6), st.elev]);
        coord[mtag] = [mx / mt, my / mt, st.elev];
        A.fix.push([mtag, 0, 0, 1, 1, 1, 0]);
        A.diaphragms.push({ story: st.name, master: mtag, slaves, z: st.elev });
        rec.master = mtag;
      }
      A.stories.push(rec);
    });

    // masses to arrays with dirs
    const dirs = (ms.dirs || [true, true, false]);
    A.massDirs = dirs.map(v => v ? 1 : 0);
    Object.keys(A.masses).forEach(t => { A.masses[t] = +A.masses[t].toFixed(6); });
    A.totalMass = Object.values(A.masses).reduce((a, b) => a + b, 0);
    // ---------- automatic equivalent lateral force (SNI 1726:2019 §7.8) for Quake patterns with p.auto ----------
    // weight per story from the mass source (wx = Σ m·g of the nodes nearest to that floor), Fx = Cvx·V with Cvx = wx·hx^k/Σ wi·hi^k,
    // applied at the centre of mass (diaphragm master, else spread over the floor nodes by mass) + torsion Mz = Fx·e, e = ecc × plan size normal to the load
    A.autoSeismic = [];
    const autoPats = M.patterns.filter(p => p.type === 'Quake' && p.auto);
    if (autoPats.length && stories.length > 1) {
      const sz = (M.settings || {}).seismic || {}, z0 = stories[0].elev, ups = stories.slice(1);
      const wAt = ups.map(() => 0), nodesAt = ups.map(() => []);
      Object.entries(A.masses).forEach(([t, m]) => { const c = coord[t]; if (!c || c[2] <= z0 + 1e-3) return; let k = 0, best = Infinity; ups.forEach((st, i) => { const d = Math.abs(st.elev - c[2]); if (d < best) { best = d; k = i; } }); wAt[k] += m * g; nodesAt[k].push(+t); });
      const W = wAt.reduce((a, b) => a + b, 0), hn = ups[ups.length - 1].elev - z0;
      autoPats.forEach(p => {
        const dir = p.dir === 'Y' ? 1 : 0, o = OS.eqStatic({ SDS: +(p.SDS ?? sz.SDS ?? 0.8), SD1: +(p.SD1 ?? sz.SD1 ?? 0.5), S1: +(p.S1 || sz.S1 || 0), TL: +(p.TL || 6), R: +(p.R ?? sz.R ?? 8), Ie: +(p.Ie ?? sz.Ie ?? 1), sys: sz.system, hn, T: +(p.T || 0), W });
        const ecc = +(p.ecc ?? 0.05), hk = ups.map((st, i) => wAt[i] * Math.pow(st.elev - z0, o.k)), shk = hk.reduce((a, b) => a + b, 0) || 1, rows = [];
        ups.forEach((st, i) => {
          const Fx = o.V * hk[i] / shk, rec = A.stories.find(r => r.name === st.name) || {}, fl = rec.nodes && rec.nodes.length ? rec.nodes : nodesAt[i];
          const Ax = Math.min(3, Math.max(1, +((p.Ax || {})[st.name]) || 1));   // torsional amplification §7.8.4.3 (from Apply Ax), 1 ≤ Ax ≤ 3
          const xs = fl.map(t => coord[t]).filter(Boolean), ext = xs.length ? Math.max(...xs.map(c => c[1 - dir])) - Math.min(...xs.map(c => c[1 - dir])) : 0, Mz = Fx * ecc * Ax * ext * (dir ? 1 : -1);
          const F = [0, 0, 0, 0, 0, 0]; F[dir] = Fx;
          if (rec.master) { F[5] = Mz; addNodal(p.name, rec.master, F); }
          else if (fl.length) { const ms = fl.map(t => A.masses[t] || 0), mt = ms.reduce((a, b) => a + b, 0) || fl.length; fl.forEach((t, j) => { const sh = (mt ? (ms[j] || (mt === fl.length ? 1 : 0)) / mt : 1 / fl.length), Fj = [0, 0, 0, 0, 0, 0]; Fj[dir] = Fx * sh; addNodal(p.name, t, Fj); });
            if (Mz) warnings.push(`${p.name}: story ${st.name} has no rigid diaphragm — the accidental torsion (${Mz.toFixed(1)} kNm) is not applied.`); }
          rows.push({ story: st.name, z: st.elev, h: +(st.elev - z0).toFixed(4), w: +wAt[i].toFixed(3), Cvx: +(hk[i] / shk).toFixed(5), Fx: +Fx.toFixed(3), e: +(ecc * Ax * ext).toFixed(4), Ax, Mz: +Mz.toFixed(3), master: !!rec.master });
        });
        A.autoSeismic.push(Object.assign({ pat: p.name, dir: dir ? 'Y' : 'X', ecc, W: +W.toFixed(3), hn: +hn.toFixed(4), rows, sys: sz.system || '', SDS: +(p.SDS ?? sz.SDS ?? 0.8), SD1: +(p.SD1 ?? sz.SD1 ?? 0.5), R: +(p.R ?? sz.R ?? 8), Ie: +(p.Ie ?? sz.Ie ?? 1), Tin: +(p.T || 0) }, o));
      });
    }
    // patterns with no loads still exist
    M.patterns.forEach(p => pat(p.name));
    // ---------- rigid end offsets (Analysis Options › Rigid-zone factor; 0 = off) ----------
    // End length offsets from the connectivity: a beam end is offset by half the extent of the widest column at the joint
    // (measured along the beam), a column end by half the depth of the deepest beam (measured along the column).
    // Offset in OpenSees = rigid-zone factor × end length: geomTransf ... -jntOffset dXi dYi dZi dXj dYj dZj (global).
    // Member loads on the rigid parts are moved to the joints (force w·a and moment r × F), so the load total is unchanged.
    const rzf = Math.max(0, Math.min(1, +S.rigidZone || 0));
    A.rigidZone = rzf;
    if (rzf > 0) {
      const dims = (name) => { const s = M.frameSections.find(q => q.name === name); if (!s) return null;
        if (s.shape === 'RectRC' || s.shape === 'Rect') return [+s.h / 1000, +s.b / 1000];
        if (s.shape === 'CircRC' || s.shape === 'Circ' || s.shape === 'Pipe') return [+s.D / 1000, +s.D / 1000];
        if (s.shape === 'ISteel') return [+s.d / 1000, +s.bf / 1000];
        const p = OS.secProps(s); return p && p.A > 0 ? [Math.sqrt(12 * p.I3 / p.A), Math.sqrt(12 * p.I2 / p.A)] : null; };
      const half = (fr, u) => { const d = dims(fr.sec); return d && isFinite(d[0]) && isFinite(d[1]) ? 0.5 * (d[0] * Math.abs(V.dot(fr.axes.y, u)) + d[1] * Math.abs(V.dot(fr.axes.z, u))) : 0; };
      const lastSeg = {}; A.frames.forEach(fr => { lastSeg[fr.fid] = Math.max(lastSeg[fr.fid] ?? 0, fr.seg); });
      const atJoint = {}; const isVert = (fr) => Math.abs(fr.axes.x[2]) > 0.999, isHorz = (fr) => Math.abs(fr.axes.x[2]) < 1e-3;
      A.frames.forEach(fr => { if (fr.seg === 0) (atJoint[fr.i] = atJoint[fr.i] || []).push(fr); if (fr.seg === lastSeg[fr.fid]) (atJoint[fr.j] = atJoint[fr.j] || []).push(fr); });
      const eleBy = {}; A.elements.forEach(e => { eleBy[e.tag] = e; });
      const pzEle = new Set(A.elements.filter(e => e.role === 'panelzone').flatMap(e => e.nodes));
      let nOff = 0;
      A.frames.forEach(fr => {
        const e = eleBy[fr.tag]; if (!e || !e.transf || e.type === 'corotTruss' || e.transf.type === 'Corotational') return;
        if (!(isVert(fr) || isHorz(fr))) return;            // braces / inclined members: no automatic offset
        const endLen = (jt) => { if (pzEle.has(jt)) return 0; let o = 0; (atJoint[jt] || []).forEach(o2 => { if (o2 === fr) return;
          if (isHorz(fr) && isVert(o2)) o = Math.max(o, half(o2, fr.axes.x)); else if (isVert(fr) && isHorz(o2)) o = Math.max(o, half(o2, fr.axes.x)); }); return o; };
        let oi = fr.seg === 0 ? rzf * endLen(fr.i) : 0, oj = fr.seg === lastSeg[fr.fid] ? rzf * endLen(fr.j) : 0;
        if (oi + oj > 0.5 * fr.L) { const k = 0.5 * fr.L / (oi + oj); oi *= k; oj *= k; warnOnce('rzlong', 'Rigid end offsets longer than half a member were reduced to half its length (short members at large joints).'); }
        if (oi + oj <= 1e-6) return;
        const dI = fr.axes.x.map(v => +(v * oi).toFixed(6)), dJ = fr.axes.x.map(v => +(-v * oj).toFixed(6));
        e.transf = Object.assign({}, e.transf, { off: dI.concat(dJ) });
        fr.off = [+oi.toFixed(5), +oj.toFixed(5)]; fr.Lf = +(fr.L - oi - oj).toFixed(5); nOff++;
        // member loads on the rigid lengths → joint loads (resultant at the middle of each rigid part)
        Object.values(A.patterns).forEach(p => p.ele.forEach(r => { if (r[0] !== fr.tag) return;
          const wg = [0, 1, 2].map(i => r[1] * fr.axes.y[i] + r[2] * fr.axes.z[i] + r[3] * fr.axes.x[i]);
          [[fr.i, dI, oi], [fr.j, dJ, oj]].forEach(([nt, d, a]) => { if (!(a > 0)) return;
            const F = wg.map(v => v * a), Mm = V.cross(d.map(v => v / 2), F), cur = p.nodal[nt] || [0, 0, 0, 0, 0, 0];
            p.nodal[nt] = cur.map((v, i) => v + (i < 3 ? F[i] : Mm[i - 3])); }); }));
      });
      A.rigidOffsets = nOff;
    }
    // round pattern values
    Object.values(A.patterns).forEach(p => { Object.keys(p.nodal).forEach(k => { p.nodal[k] = p.nodal[k].map(v => +v.toFixed(6)); }); p.ele = p.ele.map(r => r.map((v, i) => i ? +v.toFixed(6) : v)); });
    A.stats = { nodes: A.nodes.length, elements: A.elements.length, frames: A.frames.length, shells: A.shells.filter(s => s.tag).length, links: A.links.length };
    A.warnings = [...new Set(warnings)];
    // section cuts, piers and spandrels (forces summed by the runner from the element forces at the cut joints)
    A.cuts = OS.Groups && OS.Groups.buildCuts ? OS.Groups.buildCuts(M, A) : [];
    // laboratory protocols (OS.Lab): explicit displacement path and control joint for Pushover cases
    A.cases = (M.cases || []).map(c => c.type === 'Pushover' && ((c.protocol && !['mono', 'cyclic'].includes(c.protocol)) || c.ctrlNode) ? Object.assign({}, c, { path: OS.Lab ? OS.Lab.path(c) : null, ctrlTag: c.ctrlNode && mNode[c.ctrlNode] ? mNode[c.ctrlNode] : null }) : c);
    return A;
  };

  // ---------- merge coincident joints (tolerance in m): references move to the first joint, restraints are combined ----------
  OS.mergeJoints = (M, tol = 0.001) => {
    const keep = {}, map = {}, key = (n) => [n.x, n.y, n.z].map(v => Math.round(v / tol)).join(',');
    M.nodes.forEach(n => { const k = key(n); if (keep[k]) { map[n.id] = keep[k].id; keep[k].restraint = keep[k].restraint.map((v, i) => v || (n.restraint || [])[i] ? 1 : 0); if (n.spring && !keep[k].spring) keep[k].spring = n.spring; } else keep[k] = n; });
    const r = (id) => map[id] || id, n0 = M.nodes.length;
    if (!Object.keys(map).length) return 0;
    M.frames.forEach(f => { f.i = r(f.i); f.j = r(f.j); });
    M.areas.forEach(a => { a.nodes = a.nodes.map(r).filter((x, i, arr) => arr.indexOf(x) === i); });
    (M.linkEls || []).forEach(l => { l.i = r(l.i); l.j = r(l.j); });
    (M.loads.nodal || []).forEach(l => { l.node = r(l.node); });
    M.nodes = M.nodes.filter(n => !map[n.id]);
    return n0 - M.nodes.length;
  };

  // ---------- pre-run model checks (Analyze › Check Model) ----------
  // Returns [{level: 'error' | 'warning' | 'info', msg, ids}] — ids are model object ids that can be selected.
  OS.modelChecks = (M, A) => {
    const out = [], add = (level, msg, ids) => out.push({ level, msg, ids: ids || [] });
    const P = {}; M.nodes.forEach(n => { P[n.id] = n; });
    if (!M.nodes.some(n => (n.restraint || []).some(v => v)) && !M.nodes.some(n => n.spring)) add('error', 'No supports: no joint is restrained and there are no support springs — the structure is a mechanism.');
    // joints not used by any frame, area or link (and not a support with a spring)
    const used = new Set(); M.frames.forEach(f => { used.add(f.i); used.add(f.j); }); M.areas.forEach(a => a.nodes.forEach(n => used.add(n)));
    (M.linkEls || []).forEach(l => { used.add(l.i); used.add(l.j); });
    const free = M.nodes.filter(n => !used.has(n.id)).map(n => n.id);
    if (free.length) add('warning', `${free.length} joint(s) are not connected to any frame, area or link (they are left out of the analysis; loads or masses on them are lost).`, free);
    // coincident joints (≤ 1 mm) that are different objects
    const key = (n) => [n.x, n.y, n.z].map(v => Math.round(v * 1000)).join(','), seen = {}, dup = [];
    M.nodes.forEach(n => { const k = key(n); if (seen[k]) dup.push(seen[k], n.id); else seen[k] = n.id; });
    if (dup.length) add('warning', `${new Set(dup).size} joints lie on top of another joint (≤ 1 mm) but are separate objects: members meeting there are NOT connected. Merge them (Edit › Merge Coincident Joints) unless this is intended.`, [...new Set(dup)]);
    // zero-length and duplicate frames
    const L0 = M.frames.filter(f => P[f.i] && P[f.j] && Math.hypot(P[f.i].x - P[f.j].x, P[f.i].y - P[f.j].y, P[f.i].z - P[f.j].z) < 1e-3).map(f => f.id);
    if (L0.length) add('error', `${L0.length} frame(s) have zero length (both ends within 1 mm).`, L0);
    const fk = {}, fd = []; M.frames.forEach(f => { const k = [f.i, f.j].sort().join('|'); if (fk[k]) fd.push(fk[k], f.id); else fk[k] = f.id; });
    if (fd.length) add('warning', `${new Set(fd).size} frames share both end joints with another frame (drawn twice?): stiffness and self-weight are counted twice.`, [...new Set(fd)]);
    // concrete strength entered with a sign: the dialogs expect f′c positive (the program sends compression negative to OpenSees)
    M.materials.filter(m => m.type === 'Concrete' && !(+m.fc > 0)).forEach(m => add('error', `Material ${m.name}: f′c = ${m.fc} — enter f′c as a positive number (MPa); compression is made negative for OpenSees automatically.`));
    { const we = OS.wallEdgeColumns(M); if (we.length) add('warning', `${we.length} column(s) on wall edges have Hinge / Elastic behaviour: their axial force is elastic and takes the wall overturning without limit. Give them a Fiber section (boundary column) or remove them where the wall boundary zone models them.`, we); }
    if (A) {
      // DOFs with no stiffness: nodes reached only by trusses / translational springs, rotations not restrained
      const types = {}; A.elements.forEach(e => e.nodes.forEach(n => { (types[n] = types[n] || new Set()).add(e.type === 'zeroLength' && e.dirs && !e.dirs.some(d => d > 3) ? 'ztrans' : e.type); }));
      const fixedRot = new Set(A.fix.filter(f => f[4] && f[5] && f[6]).map(f => f[0]));
      const trussOnly = Object.entries(types).filter(([n, t]) => [...t].every(x => x === 'corotTruss' || x === 'Truss' || x === 'ztrans') && !fixedRot.has(+n)).map(([n]) => +n);
      if (trussOnly.length) { const ids = M.nodes.filter(n => A.nodes.some(([t, x, y, z]) => trussOnly.includes(t) && Math.abs(x - n.x) + Math.abs(y - n.y) + Math.abs(z - n.z) < 1e-6)).map(n => n.id);
        add('error', `${trussOnly.length} joint(s) are connected only to trusses / translational springs: their rotations have no stiffness and the stiffness matrix is singular. Restrain the rotations of these joints (Assign › Joint › Restraints rx ry rz) or connect a frame.`, ids); }
      // mass for dynamic cases
      const dyn = M.cases.filter(c => ['Modal', 'ResponseSpectrum', 'TimeHistory', 'IDA'].includes(c.type));
      if (dyn.length && !(A.totalMass > 0)) add('error', `No mass in the model but ${dyn.map(c => c.name).join(', ')} need(s) it: check the Mass Source (Define › Mass Source).`);
      A.diaphragms.forEach(d => { if (!(A.masses[d.master] > 0) && !d.slaves.some(t => A.masses[t] > 0)) add('warning', `Floor ${d.story}: rigid diaphragm without mass (story is not excited in modal / time-history analyses).`); });
      // cases with time-history function but no record points
      M.cases.filter(c => c.type === 'TimeHistory' && c.func).forEach(c => { const f = M.functions.find(q => q.name === c.func); if (f && !((f.values || f.data || []).length)) add('warning', `Case ${c.name}: function ${c.func} has no values.`); });
      if (OS.Diag) OS.Diag.connectivity(M, A).forEach(c => out.push(c));
      if (A.rigidZone > 0) add('info', `Rigid end offsets: factor ${A.rigidZone}, ${A.rigidOffsets || 0} frame elements with an offset.`);
      add('info', `Analysis model: ${A.stats.nodes} nodes, ${A.stats.elements} elements, total mass ${A.totalMass.toFixed(2)} t, ${A.diaphragms.length} rigid diaphragms.`);
    }
    return out;
  };
})(typeof window !== 'undefined' ? window : globalThis);
