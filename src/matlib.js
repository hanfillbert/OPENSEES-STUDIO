/* OpenSees Studio — uniaxial material library
   - one place that turns a material definition into the exact OpenSees uniaxialMaterial arguments
   - JavaScript ports of the OpenSees state determination for Elastic, ElasticPP, Steel01, Steel02,
     Concrete01 and Concrete02 (same branches and history variables as the OpenSees C++ sources),
     used for the interactive hysteresis / moment–curvature previews.
   Every preview can be checked against OpenSees itself: the generated runner repeats the same
   strain protocols with testUniaxialMaterial / zeroLengthSection and stores the curves. */
(function (G) {
  const OS = G.OS = G.OS || {};
  const MPA = 1000;
  const Mat = OS.Mat = {};

  // ---------- catalogue (what the Define › Material dialog offers) ----------
  Mat.models = {
    Concrete: ['Concrete02', 'Concrete01', 'Concrete04', 'Elastic'],
    Rebar: ['Steel02', 'Steel01', 'SteelMPF', 'ReinforcingSteel', 'Elastic'],
    Steel: ['Steel02', 'Steel01', 'SteelMPF', 'Elastic'],
    Uniaxial: ['Elastic', 'ElasticPP', 'Steel01', 'Steel02', 'Hysteretic', 'IMKPeakOriented', 'ModIMKPeakOriented', 'Pinching4', 'BoucWen', 'MultiLinear', 'ViscousDamper', 'ElasticPPGap', 'ENT', 'MinMax', 'Concrete01', 'Concrete02', 'Concrete04', 'SteelMPF'],
  };
  // argument schemas for models whose arguments are passed straight through (order = OpenSees order).
  // s: true marks stress-like values that are entered in MPa for section materials (converted to kN/m²).
  // Sources: OpenSeesPy documentation pages of each material.
  Mat.schema = {
    Concrete04: [['fc', "f'c (positif)", 30, 1], ['ec0', 'εc at peak', 0.002], ['ecu', 'εcu', 0.004], ['E', 'Ec', 25743, 1], ['ftRatio', "ft / f'c", 0.1], ['et', 'εt ultimate tension', 0.0002], ['beta', 'beta (residual tension)', 0.1]],
    ReinforcingSteel: [['fy', 'fy', 420, 1], ['fu', 'fu', 525, 1], ['E', 'Es', 200000, 1], ['Esh', 'Esh', 4000, 1], ['eps_sh', 'εsh (onset of hardening)', 0.01], ['eps_ult', 'εult', 0.1]],
    SteelMPF: [['fy', 'fy+', 420, 1], ['fyn', 'fy− (positif)', 420, 1], ['E', 'E0', 200000, 1], ['b', 'b+', 0.01], ['bn', 'b−', 0.01], ['R0', 'R0', 20], ['cR1', 'cR1', 0.925], ['cR2', 'cR2', 0.15]],
    // OpenSees ≥ 3.6: uniaxialMaterial IMKPeakOriented $tag $Ke $dp+ $dpc+ $du+ $Fy+ $FmaxFy+ $FresFy+ $dp− $dpc− $du− $Fy− $FmaxFy− $FresFy− $ΛS $ΛC $ΛA $ΛK $cS $cC $cA $cK $D+ $D− (all positive)
    IMKPeakOriented: [['Ke', 'Ke elastic stiffness', 50000], ['dp_pos', 'θp+ pre-capping plastic rotation', 0.03], ['dpc_pos', 'θpc+ post-capping rotation', 0.1], ['du_pos', 'θu+ ultimate rotation', 0.2],
      ['Fy_pos', 'My+ (positive)', 300], ['FmaxFy_pos', 'Mc/My +', 1.1], ['FresFy_pos', 'Mres/My +', 0.2], ['dp_neg', 'θp−', 0.03], ['dpc_neg', 'θpc−', 0.1], ['du_neg', 'θu−', 0.2],
      ['Fy_neg', 'My− (enter positive)', 300], ['FmaxFy_neg', 'Mc/My −', 1.1], ['FresFy_neg', 'Mres/My −', 0.2], ['Lamda_S', 'ΛS', 1], ['Lamda_C', 'ΛC', 1], ['Lamda_A', 'ΛA', 1], ['Lamda_K', 'ΛK', 1],
      ['c_S', 'cS', 1], ['c_C', 'cC', 1], ['c_A', 'cA', 1], ['c_K', 'cK', 1], ['D_pos', 'D+', 1], ['D_neg', 'D−', 1]],
    ModIMKPeakOriented: [['K0', 'K0 elastic stiffness', 50000], ['as_Plus', 'as+ (hardening)', 0.03], ['as_Neg', 'as−', 0.03], ['My_Plus', 'My+', 300], ['My_Neg', 'My− (negatif)', -300],
      ['Lamda_S', 'Λs', 1000], ['Lamda_C', 'Λc', 1000], ['Lamda_A', 'Λa', 1000], ['Lamda_K', 'Λk', 1000], ['c_S', 'cS', 1], ['c_C', 'cC', 1], ['c_A', 'cA', 1], ['c_K', 'cK', 1],
      ['theta_p_Plus', 'θp+', 0.03], ['theta_p_Neg', 'θp−', 0.03], ['theta_pc_Plus', 'θpc+', 0.1], ['theta_pc_Neg', 'θpc−', 0.1], ['Res_Pos', 'residual+', 0.2], ['Res_Neg', 'residual−', 0.2],
      ['theta_u_Plus', 'θu+', 0.2], ['theta_u_Neg', 'θu−', 0.2], ['D_Plus', 'D+', 1], ['D_Neg', 'D−', 1]],
    Pinching4: [['ePf1', 'ePf1', 100], ['ePd1', 'ePd1', 0.005], ['ePf2', 'ePf2', 150], ['ePd2', 'ePd2', 0.02], ['ePf3', 'ePf3', 160], ['ePd3', 'ePd3', 0.04], ['ePf4', 'ePf4', 30], ['ePd4', 'ePd4', 0.08],
      ['eNf1', 'eNf1', -100], ['eNd1', 'eNd1', -0.005], ['eNf2', 'eNf2', -150], ['eNd2', 'eNd2', -0.02], ['eNf3', 'eNf3', -160], ['eNd3', 'eNd3', -0.04], ['eNf4', 'eNf4', -30], ['eNd4', 'eNd4', -0.08],
      ['rDispP', 'rDispP', 0.5], ['rForceP', 'rForceP', 0.25], ['uForceP', 'uForceP', 0.05], ['rDispN', 'rDispN', 0.5], ['rForceN', 'rForceN', 0.25], ['uForceN', 'uForceN', 0.05],
      ['gK1', 'gK1', 1], ['gK2', 'gK2', 0.2], ['gK3', 'gK3', 0.3], ['gK4', 'gK4', 0.2], ['gKLim', 'gKLim', 0.9], ['gD1', 'gD1', 0.5], ['gD2', 'gD2', 0.5], ['gD3', 'gD3', 2], ['gD4', 'gD4', 2], ['gDLim', 'gDLim', 0.5],
      ['gF1', 'gF1', 1], ['gF2', 'gF2', 0], ['gF3', 'gF3', 1], ['gF4', 'gF4', 1], ['gFLim', 'gFLim', 0.9], ['gE', 'gE', 10], ['dmgType', 'damage type (cycle/energy)', 'energy']],
    BoucWen: [['alpha', 'α (post-yield ratio)', 0.05], ['ko', 'k0', 10000], ['n', 'n', 2], ['gamma', 'γ', 0.5], ['beta', 'β', 0.5], ['Ao', 'A0', 1], ['deltaA', 'δA', 0], ['deltaNu', 'δν', 0], ['deltaEta', 'δη', 0]],
    ViscousDamper: [['K_el', 'K elastis (seri)', 100000], ['Cd', 'Cd', 500], ['alphaV', 'velocity exponent α', 0.35]],
    MultiLinear: [['pts', 'Points (ε1 σ1 ε2 σ2 …), space-separated', '0.002 200 0.01 250 0.05 260']],
    MinMax: [['inner', 'Wrapped material (name)', ''], ['minStrain', 'min strain', -0.05], ['maxStrain', 'max strain', 0.05]],
  };
  Mat.preview = new Set(['Elastic', 'ElasticPP', 'Steel01', 'Steel02', 'Concrete01', 'Concrete02', 'ENT']);
  Mat.info = {
    Concrete02: 'Mohd Yassin (Kent-Scott-Park) concrete with tension, linear softening and unloading/reloading λ. The usual choice for RC fibers.',
    Concrete01: 'Kent-Scott-Park concrete without tension, linear unloading (Karsan-Jirsa).',
    Steel02: 'Giuffré-Menegotto-Pinto steel with the Bauschinger effect (R0, cR1, cR2). Standard for rebar.',
    Steel01: 'Bilinear steel with kinematic hardening.',
    Elastic: 'Linier elastis.',
    ElasticPP: 'Elastis-plastis sempurna.',
    Hysteretic: 'Trilinear with pinching and degradation (hinges/springs/non-RC elements). Cyclic preview from OpenSees only (runner).',
    ElasticPPGap: 'Elastic-plastic with a gap: impact/bearings.',
    ENT: 'Elastic, no tension (compression only).',
    Concrete04: 'Popovics concrete with exponential tension. Suits a Mander-confined core.',
    ReinforcingSteel: 'Chang & Mander rebar: yield plateau, strain hardening to fu, Bauschinger effect. Buckling/fatigue options not used.',
    SteelMPF: 'Menegotto-Pinto (Filippou) with separate tension and compression parameters.',
    IMKPeakOriented: 'Ibarra-Medina-Krawinkler plastic hinge, peak-oriented (current OpenSees version): capping, post-capping, residual and cyclic deterioration (reference energy = Λ·My). All values positive. For beam/column moment hinges (M–θ).',
    ModIMKPeakOriented: 'OLD version of the IMK hinge — OpenSees 3.8 says it has been replaced; prefer IMKPeakOriented (kept so old models still run).',
    Pinching4: 'Four-point pinching model with stiffness and strength degradation. Suits joints, masonry and shear.',
    BoucWen: 'Smooth Bouc-Wen hysteresis (isolators, hysteretic dampers).',
    MultiLinear: 'Multilinear backbone (symmetric) with elastic unloading.',
    ViscousDamper: 'Maxwell viscous damper (series spring + dashpot F = Cd·v^α). Rate-dependent, so no quasi-static test.',
    MinMax: 'Wrapper: the inner material fails (force = 0) when the strain leaves [min, max].',
  };

  // ---------- OpenSees arguments (units kN, m; section materials are entered in MPa) ----------
  Mat.uniax = (m, conf) => {
    const K = conf || 1, raw = m.type === 'Uniaxial', f = raw ? 1 : MPA;
    switch (m.model) {
      case 'Elastic': return { type: 'Elastic', args: [m.E * f] };
      case 'ENT': return { type: 'ENT', args: [m.E * f] };
      case 'ElasticPP': return { type: 'ElasticPP', args: [m.E * f, +m.epsyP || (m.fy / m.E), -(Math.abs(+m.epsyN || +m.epsyP || (m.fy / m.E)))] };
      case 'ElasticPPGap': return { type: 'ElasticPPGap', args: [m.E * f, +m.Fy * (raw ? 1 : MPA), +m.gap] };
      case 'Steel01': return { type: 'Steel01', args: [m.fy * f, m.E * f, m.b ?? 0.01] };
      case 'Steel02': return { type: 'Steel02', args: [m.fy * f, m.E * f, m.b ?? 0.01, m.R0 ?? 18, m.cR1 ?? 0.925, m.cR2 ?? 0.15] };
      case 'Hysteretic': return { type: 'Hysteretic', args: ['s1p', 'e1p', 's2p', 'e2p', 's3p', 'e3p', 's1n', 'e1n', 's2n', 'e2n', 's3n', 'e3n'].map(k => (/^s/.test(k) ? f : 1) * (+m[k] || 0)).concat([+(m.pinchX ?? 1), +(m.pinchY ?? 1), +m.damage1 || 0, +m.damage2 || 0, +m.beta || 0]) };
      case 'Concrete04': { const fc = m.fc * f; return { type: 'Concrete04', args: [-fc, -(m.ec0 || 0.002), -(m.ecu || 0.004), m.E * f, (m.ftRatio ?? 0.1) * fc, +(m.et ?? 0.0002), +(m.beta ?? 0.1)] }; }
      case 'ReinforcingSteel': return { type: 'ReinforcingSteel', args: [m.fy * f, (m.fu || m.fy * 1.25) * f, m.E * f, (m.Esh || m.E * 0.02) * f, +(m.eps_sh ?? 0.01), +(m.eps_ult ?? 0.1)] };
      case 'SteelMPF': return { type: 'SteelMPF', args: [m.fy * f, (m.fyn || m.fy) * f, m.E * f, m.b ?? 0.01, m.bn ?? m.b ?? 0.01, m.R0 ?? 20, m.cR1 ?? 0.925, m.cR2 ?? 0.15] };
      case 'IMKPeakOriented': return { type: 'IMKPeakOriented', args: Mat.schema.IMKPeakOriented.map(([k, , d]) => Math.abs(+(m[k] ?? d))) };
      case 'ModIMKPeakOriented': return { type: 'ModIMKPeakOriented', args: Mat.schema.ModIMKPeakOriented.map(([k, , d]) => +(m[k] ?? d)) };
      case 'Pinching4': { const sc = Mat.schema.Pinching4; return { type: 'Pinching4', args: sc.filter(([k]) => k !== 'dmgType').map(([k, , d]) => +(m[k] ?? d)).concat([m.dmgType === 'cycle' ? 'cycle' : 'energy']) }; }
      case 'BoucWen': return { type: 'BoucWen', args: Mat.schema.BoucWen.map(([k, , d]) => +(m[k] ?? d)) };
      case 'ViscousDamper': return { type: 'ViscousDamper', args: [+(m.K_el ?? 1e5), +(m.Cd ?? 500), +(m.alphaV ?? 0.35)], rate: true };
      case 'MultiLinear': { const v = String(m.pts || '0.002 200 0.01 250 0.05 260').trim().split(/[\s,;]+/).filter(Boolean).map(Number).filter(x => isFinite(x)); return { type: 'MultiLinear', args: v.map((x, i) => i % 2 ? x * f : x) }; }
      case 'MinMax': return { type: 'MinMax', args: ['-min', +(m.minStrain ?? -0.05), '-max', +(m.maxStrain ?? 0.05)], inner: m.inner };
      case 'Concrete01': case 'Concrete02': {
        const fc = m.fc * f, ec0 = m.ec0 || 0.002, ecu = m.ecu || 0.0035, ft = (m.ftRatio ?? 0.1) * fc, fcuR = m.fcuRatio ?? 0.2;
        const fcc = K * fc, ecc = ec0 * (1 + 5 * (K - 1)), eu = K > 1 ? Math.max(0.012, 3 * ecu) : ecu;
        if (m.model === 'Concrete01') return { type: 'Concrete01', args: [-fcc, -ecc, -fcuR * fcc, -eu] };
        const Ets = m.Ets ? m.Ets * f : ft / 0.002;
        return { type: 'Concrete02', args: [-fcc, -ecc, -fcuR * fcc, -eu, m.lambda ?? 0.1, ft, Ets] };
      }
    }
    return { type: 'Elastic', args: [(m.E || 1) * f] };
  };

  // ---------- state-determination ports ----------
  function Elastic(E) { let eps = 0, cE = 0; return { set(e) { eps = e; return { s: E * e, t: E }; }, commit() { cE = eps; }, revert() { eps = cE; }, init: E }; }
  function ENT(E) { let eps = 0; return { set(e) { eps = e; return e < 0 ? { s: E * e, t: E } : { s: 0, t: 0 }; }, commit() {}, revert() {}, init: E }; }
  function ElasticPP(E, eyp, eyn) {
    const fyp = E * eyp, fyn = E * eyn; let ep = 0, Tep = 0;
    return {
      set(e) { const st = E * (e - ep); Tep = ep; if (st > fyp) { Tep = e - fyp / E; return { s: fyp, t: 0 }; } if (st < fyn) { Tep = e - fyn / E; return { s: fyn, t: 0 }; } return { s: st, t: E }; },
      commit() { ep = Tep; }, revert() { Tep = ep; }, init: E,
    };
  }
  function Steel01(fy, E, b) { // bilinear kinematic hardening (Steel01 with default a1..a4)
    const Esh = b * E; let cS = 0, cE = 0, tS = 0, tE = 0;
    return {
      set(e) { let s = cS + E * (e - cE), t = E; const up = Esh * e + fy * (1 - b), lo = Esh * e - fy * (1 - b); if (s > up) { s = up; t = Esh; } else if (s < lo) { s = lo; t = Esh; } tS = s; tE = e; return { s, t }; },
      commit() { cS = tS; cE = tE; }, revert() { tS = cS; tE = cE; }, init: E,
    };
  }
  function Steel02(Fy, E0, b, R0, cR1, cR2) { // Menegotto-Pinto, a1..a4 = 0,1,0,1 (no isotropic shift)
    const a1 = 0, a2 = 1, a3 = 0, a4 = 1, Esh = b * E0, epsy = Fy / E0;
    const C = { kon: 0, epsmax: epsy, epsmin: -epsy, epspl: 0, epss0: 0, sigs0: 0, epsr: 0, sigr: 0, eps: 0, sig: 0, e: E0 };
    let T = Object.assign({}, C);
    return {
      set(eps) {
        T = Object.assign({}, C); T.eps = eps; const deps = eps - C.eps;
        if (T.kon === 0 || T.kon === 3) {
          if (Math.abs(deps) < 10 * Number.EPSILON) { T.e = E0; T.sig = 0; T.kon = 3; return { s: T.sig, t: T.e }; }
          T.epsmax = epsy; T.epsmin = -epsy;
          if (deps < 0) { T.kon = 2; T.epss0 = T.epsmin; T.sigs0 = -Fy; T.epspl = T.epsmin; } else { T.kon = 1; T.epss0 = T.epsmax; T.sigs0 = Fy; T.epspl = T.epsmax; }
        }
        if (T.kon === 2 && deps > 0) {
          T.kon = 1; T.epsr = C.eps; T.sigr = C.sig; if (C.eps < T.epsmin) T.epsmin = C.eps;
          const d1 = (T.epsmax - T.epsmin) / (2 * a4 * epsy), shft = 1 + a3 * Math.pow(d1, 0.8);
          T.epss0 = (Fy * shft - Esh * epsy * shft - T.sigr + E0 * T.epsr) / (E0 - Esh); T.sigs0 = Fy * shft + Esh * (T.epss0 - epsy * shft); T.epspl = T.epsmax;
        } else if (T.kon === 1 && deps < 0) {
          T.kon = 2; T.epsr = C.eps; T.sigr = C.sig; if (C.eps > T.epsmax) T.epsmax = C.eps;
          const d1 = (T.epsmax - T.epsmin) / (2 * a2 * epsy), shft = 1 + a1 * Math.pow(d1, 0.8);
          T.epss0 = (-Fy * shft + Esh * epsy * shft - T.sigr + E0 * T.epsr) / (E0 - Esh); T.sigs0 = -Fy * shft + Esh * (T.epss0 + epsy * shft); T.epspl = T.epsmin;
        }
        const xi = Math.abs((T.epspl - T.epss0) / epsy), R = R0 * (1 - (cR1 * xi) / (cR2 + xi));
        const epsrat = (eps - T.epsr) / (T.epss0 - T.epsr), dum1 = 1 + Math.pow(Math.abs(epsrat), R), dum2 = Math.pow(dum1, 1 / R);
        T.sig = (b * epsrat + (1 - b) * epsrat / dum2) * (T.sigs0 - T.sigr) + T.sigr;
        T.e = (b + (1 - b) / (dum1 * dum2)) * (T.sigs0 - T.sigr) / (T.epss0 - T.epsr);
        return { s: T.sig, t: T.e };
      },
      commit() { Object.assign(C, T); }, revert() { T = Object.assign({}, C); }, init: E0,
    };
  }
  function Concrete01(fpc, epsc0, fpcu, epscu) { // all negative (compression)
    const Ec0 = 2 * fpc / epsc0;
    const C = { min: 0, end: 0, slope: Ec0, strain: 0, stress: 0 }; let T = Object.assign({}, C), Tt = Ec0;
    const envelope = () => { if (T.strain > epsc0) { const eta = T.strain / epsc0; T.stress = fpc * (2 * eta - eta * eta); Tt = Ec0 * (1 - eta); } else if (T.strain > epscu) { Tt = (fpc - fpcu) / (epsc0 - epscu); T.stress = fpc + Tt * (T.strain - epsc0); } else { T.stress = fpcu; Tt = 0; } };
    const unload = () => {
      let ts = T.min; if (ts < epscu) ts = epscu; const eta = ts / epsc0;
      const ratio = eta < 2 ? 0.145 * eta * eta + 0.13 * eta : 0.707 * (eta - 2) + 0.834;
      T.end = ratio * epsc0; const t1 = T.min - T.end, t2 = T.stress / Ec0;
      if (t1 > -Number.EPSILON) T.slope = Ec0; else if (t1 <= t2) { T.end = T.min - t1; T.slope = T.stress / t1; } else { T.end = T.min - t2; T.slope = Ec0; }
    };
    const reload = () => {
      if (T.strain <= T.min) { T.min = T.strain; envelope(); unload(); }
      else if (T.strain <= T.end) { T.stress = T.slope * (T.strain - T.end); Tt = T.slope; }
      else { T.stress = 0; Tt = 0; }
    };
    return {
      set(e) {
        T = Object.assign({}, C); T.strain = e;
        if (Math.abs(e - C.strain) < Number.EPSILON) { T.stress = C.stress; return { s: T.stress, t: T.slope }; }
        if (e > 0) { T.stress = 0; Tt = 0; return { s: 0, t: 0 }; }
        const temp = C.stress + T.slope * (e - C.strain);
        if (e < C.strain) reload();
        else if (temp <= 0) { T.stress = temp; Tt = T.slope; }
        else { T.stress = 0; Tt = 0; }
        return { s: T.stress, t: Tt };
      },
      commit() { Object.assign(C, T); }, revert() { T = Object.assign({}, C); }, init: Ec0,
    };
  }
  function Concrete02(fc, epsc0, fcu, epscu, rat, ft, Ets) { // fc, epsc0, fcu, epscu negative
    const ec0 = fc * 2 / epsc0;
    const C = { ecmin: 0, dept: 0, eps: 0, sig: 0, e: ec0 }; let T = Object.assign({}, C);
    const Tens = (epsc) => { const Ec0 = 2 * fc / epsc0, eps0 = ft / Ec0, epsu = ft * (1 / Ets + 1 / Ec0); if (epsc <= eps0) return [epsc * Ec0, Ec0]; if (epsc <= epsu) return [ft - Ets * (epsc - eps0), -Ets]; return [0, 1e-10]; };
    const Compr = (epsc) => { const Ec0 = 2 * fc / epsc0, r = epsc / epsc0; if (epsc >= epsc0) return [fc * r * (2 - r), Ec0 * (1 - r)]; if (epsc > epscu) return [(fcu - fc) * (epsc - epsc0) / (epscu - epsc0) + fc, (fcu - fc) / (epscu - epsc0)]; return [fcu, 1e-10]; };
    return {
      set(eps) {
        T = Object.assign({}, C); T.eps = eps; const deps = eps - C.eps;
        if (Math.abs(deps) < Number.EPSILON) return { s: T.sig, t: T.e };
        if (eps < T.ecmin) { [T.sig, T.e] = Compr(eps); T.ecmin = eps; }
        else {
          const epsr = (fcu - rat * ec0 * epscu) / (ec0 * (1 - rat)), sigmr = ec0 * epsr;
          const [sigmm] = Compr(T.ecmin);
          const er = (sigmm - sigmr) / (T.ecmin - epsr), ept = T.ecmin - sigmm / er;
          if (eps <= ept) {
            const sigmin = sigmm + er * (eps - T.ecmin), sigmax = 0.5 * er * (eps - ept);
            T.sig = C.sig + ec0 * deps; T.e = ec0;
            if (T.sig <= sigmin) { T.sig = sigmin; T.e = er; }
            if (T.sig >= sigmax) { T.sig = sigmax; T.e = 0.5 * er; }
          } else {
            const epn = ept + T.dept;
            if (eps <= epn) { const [sicn] = Tens(T.dept); T.e = T.dept !== 0 ? sicn / T.dept : ec0; T.sig = T.e * (eps - ept); }
            else { const epstmp = eps - ept; [T.sig, T.e] = Tens(epstmp); T.dept = eps - ept; }
          }
        }
        return { s: T.sig, t: T.e };
      },
      commit() { Object.assign(C, T); }, revert() { T = Object.assign({}, C); }, init: ec0,
    };
  }
  Mat.create = ({ type, args }) => {
    const a = args;
    switch (type) {
      case 'Elastic': return Elastic(a[0]);
      case 'ENT': return ENT(a[0]);
      case 'ElasticPP': return ElasticPP(a[0], a[1], a[2]);
      case 'Steel01': return Steel01(a[0], a[1], a[2]);
      case 'Steel02': return Steel02(a[0], a[1], a[2], a[3], a[4], a[5]);
      case 'Concrete01': return Concrete01(a[0], a[1], a[2], a[3]);
      case 'Concrete02': return Concrete02(a[0], a[1], a[2], a[3], a[4], a[5], a[6]);
    }
    return null;
  };

  // ---------- loading protocols (identical in the Python runner) ----------
  // peaks: for k = 1..n: +A·k/n·pos, −A·k/n·neg ; 'mono' = single ramp ; steps per segment = 40
  Mat.protocol = (mode, A, n, posRatio, negRatio) => {
    const pts = [0], seg = 40, add = (to) => { const fr = pts[pts.length - 1]; for (let s = 1; s <= seg; s++) pts.push(fr + (to - fr) * s / seg); };
    if (mode === 'mono') { add(A * (posRatio >= negRatio ? posRatio : -negRatio)); return pts; }
    for (let k = 1; k <= n; k++) { add(A * k / n * posRatio); add(-A * k / n * negRatio); }
    add(0); return pts;
  };
  Mat.defaultProto = (m) => {
    const isC = m.model === 'Concrete01' || m.model === 'Concrete02' || m.model === 'ENT';
    if (m.type === 'Uniaxial') { const d = m.model === 'Hysteretic' ? Math.abs(+m.e3p || 0.05) : m.model === 'ElasticPP' ? 6 * Math.abs(+m.epsyP || 0.01) : m.model.startsWith('Steel') ? 15 * (m.fy / m.E) : 0.01; return { mode: 'full', A: +d.toPrecision(3), n: 3, pos: isC ? 0.1 : 1, neg: 1 }; }
    if (isC) return { mode: 'full', A: 0.006, n: 3, pos: 0.05, neg: 1 };
    return { mode: 'full', A: 0.03, n: 3, pos: 1, neg: 1 };
  };
  Mat.test = (m, proto, conf) => {
    const def = Mat.uniax(m, conf), mat = Mat.create(def); if (!mat) return null;
    const p = proto || Mat.defaultProto(m), strains = Mat.protocol(p.mode, p.A, p.n, p.pos, p.neg);
    const f = m.type === 'Uniaxial' ? 1 : 1 / MPA, y = [];
    strains.forEach(e => { const r = mat.set(e); mat.commit(); y.push(r.s * f); });
    return { x: strains, y, def };
  };

  // ---------- fiber section (same discretisation as the analysis model) ----------
  Mat.fibers = (M, s) => {
    const mm = 1e-3, out = [], get = (n) => M.materials.find(x => x.name === n) || OS.defaultMaterials()[0];
    const mat = get(s.mat), K = s.confK || 1;
    const rect = (def, ny, nz, y1, z1, y2, z2) => { const dy = (y2 - y1) / ny, dz = (z2 - z1) / nz; for (let i = 0; i < ny; i++) for (let j = 0; j < nz; j++) out.push({ y: y1 + (i + 0.5) * dy, z: z1 + (j + 0.5) * dz, A: dy * dz, def }); };
    const circ = (def, nc, nr, ri, ro) => { for (let r = 0; r < nr; r++) { const r1 = ri + (ro - ri) * r / nr, r2 = ri + (ro - ri) * (r + 1) / nr, rm = (r1 + r2) / 2; for (let c = 0; c < nc; c++) { const t = 2 * Math.PI * (c + 0.5) / nc; out.push({ y: rm * Math.cos(t), z: rm * Math.sin(t), A: Math.PI * (r2 * r2 - r1 * r1) / nc, def }); } } };
    if (s.shape === 'PolyRC') { const core = Mat.uniax(mat, K), cov = Mat.uniax(mat, 1); OS.polyFibers(s).forEach(f => out.push({ y: f.y, z: f.z, A: f.A, def: f.core ? core : cov })); }
    else if (s.shape === 'RectRC') {
      const h = s.h * mm, b = s.b * mm, c = s.cover * mm, core = Mat.uniax(mat, K), cov = Mat.uniax(mat, 1);
      const ny = Math.max(6, Math.round(s.h / 40)), nz = Math.max(4, Math.round(s.b / 60));
      rect(core, ny, nz, -h / 2 + c, -b / 2 + c, h / 2 - c, b / 2 - c);
      rect(cov, 2, nz, h / 2 - c, -b / 2, h / 2, b / 2); rect(cov, 2, nz, -h / 2, -b / 2, -h / 2 + c, b / 2);
      rect(cov, ny, 2, -h / 2 + c, -b / 2, h / 2 - c, -b / 2 + c); rect(cov, ny, 2, -h / 2 + c, b / 2 - c, h / 2 - c, b / 2);
    } else if (s.shape === 'CircRC') {
      const R = s.D * mm / 2, c = s.cover * mm; circ(Mat.uniax(mat, K), 16, 6, 0, R - c); circ(Mat.uniax(mat, 1), 16, 2, R - c, R);
    } else {
      const st = Mat.uniax(mat, 1);
      if (s.shape === 'ISteel') { const d = s.d * mm, bf = s.bf * mm, tf = s.tf * mm, tw = s.tw * mm; rect(st, 2, 8, d / 2 - tf, -bf / 2, d / 2, bf / 2); rect(st, 2, 8, -d / 2, -bf / 2, -d / 2 + tf, bf / 2); rect(st, 10, 1, -d / 2 + tf, -tw / 2, d / 2 - tf, tw / 2); }
      else if (s.shape === 'Box') { const d = s.d * mm, b = s.b * mm, t = s.t * mm; rect(st, 2, 8, d / 2 - t, -b / 2, d / 2, b / 2); rect(st, 2, 8, -d / 2, -b / 2, -d / 2 + t, b / 2); rect(st, 8, 1, -d / 2 + t, -b / 2, d / 2 - t, -b / 2 + t); rect(st, 8, 1, -d / 2 + t, b / 2 - t, d / 2 - t, b / 2); }
      else if (s.shape === 'Pipe') { const ro = s.D * mm / 2; circ(st, 24, 2, ro - s.t * mm, ro); }
      else if (s.shape === 'Rect') { const h = s.h * mm, b = s.b * mm; rect(st, 12, 6, -h / 2, -b / 2, h / 2, b / 2); }
      else if (s.shape === 'Circ') circ(st, 16, 6, 0, s.D * mm / 2);
    }
    if (s.shape === 'RectRC' || s.shape === 'CircRC' || s.shape === 'PolyRC') { const rb = Mat.uniax(get(s.rebarMat), 1); OS.rebarBars(s).forEach(([y, z, Ab]) => out.push({ y: y * mm, z: z * mm, A: Ab * mm * mm, def: rb, bar: true })); }
    return out;
  };
  // cyclic moment–curvature at constant axial load P (kN, compression negative); axis 'z' strong (M3), 'y' weak (M2)
  Mat.momentCurvature = (M, s, P, axis, phiMax, mode, n) => {
    const fib = Mat.fibers(M, s); if (!fib.length) return null;
    const objs = fib.map(f => Mat.create(f.def)); if (objs.some(o => !o)) return { error: 'This material has no JS preview yet (check it through OpenSees).' };
    const coord = (f) => axis === 'y' ? -f.z : f.y; // strain = eps0 - coord * phi
    const EA = fib.reduce((a, f, i) => a + objs[i].init * f.A, 0);
    let eps0 = P / (EA || 1); const phis = Mat.protocol(mode, phiMax, n, 1, 1), M_ = [], X = [], E0 = [];
    for (const phi of phis) {
      let ok = false; const tol = 1e-6 * Math.max(1, Math.abs(P), EA * 1e-6);
      const Nof = (e0) => { let N = 0, K = 0; fib.forEach((f, i) => { const r = objs[i].set(e0 - coord(f) * phi); N += r.s * f.A; K += r.t * f.A; }); return [N - P, K]; };
      for (let it = 0; it < 40; it++) {
        const [R, K] = Nof(eps0); if (Math.abs(R) < tol) { ok = true; break; }
        const step = R / (Math.abs(K) > 1e-9 ? K : EA * 1e-3); eps0 -= Math.max(-0.01, Math.min(0.01, step));
      }
      if (!ok) { // robust fallback: bisection on the axial strain (softening branches)
        let lo = -0.08, hi = 0.08, flo = Nof(lo)[0], fhi = Nof(hi)[0];
        if (flo * fhi <= 0) { for (let it = 0; it < 90; it++) { const mid = (lo + hi) / 2, fm = Nof(mid)[0]; if (Math.abs(fm) < tol) { lo = hi = mid; break; } if (flo * fm <= 0) { hi = mid; fhi = fm; } else { lo = mid; flo = fm; } } eps0 = (lo + hi) / 2; ok = Math.abs(Nof(eps0)[0]) < tol * 100; }
      }
      let Mz = 0; fib.forEach((f, i) => { const r = objs[i].set(eps0 - coord(f) * phi); Mz -= r.s * f.A * coord(f); objs[i].commit(); });
      X.push(phi); M_.push(Mz); E0.push(eps0); if (!ok) break;
    }
    return { x: X, y: M_, eps0: E0, fibers: fib.length };
  };
  // nominal P–M interaction (εcu = 0.003 at the extreme compression fibre, material envelopes)
  Mat.interaction = (M, s, axis) => {
    const fib = Mat.fibers(M, s); if (!fib.length) return null;
    const coord = (f) => axis === 'y' ? -f.z : f.y, cmax = Math.max(...fib.map(coord)), cmin = Math.min(...fib.map(coord)), H = cmax - cmin;
    const mono = (def, e) => { const m = Mat.create(def); if (!m) return 0; const n = 16; let r = { s: 0 }; for (let k = 1; k <= n; k++) { r = m.set(e * k / n); m.commit(); } return r.s; };
    const pts = [];
    [1, -1].forEach(sg => {
      for (let k = 0; k <= 50; k++) {
        const c = H * Math.pow(10, -1.3 + 2.6 * k / 50), top = sg > 0 ? cmax : cmin;
        let N = 0, Mz = 0;
        fib.forEach(f => { const d = sg > 0 ? top - coord(f) : coord(f) - top; const e = -0.003 + d * 0.003 / c; const st = mono(f.def, e); N += st * f.A; Mz -= st * f.A * coord(f); });
        pts.push([Mz, N]);
      }
    });
    // one closed loop: + branch (tension → compression), then − branch back (compression → tension)
    const n1 = pts.slice(0, 51), n2 = pts.slice(51).reverse();
    return n1.concat(n2, [n1[0]]);
  };

  // backbone (envelope) of models without a JS cyclic port; drawn dashed in the dialog so the user sees the shape before running OpenSees
  Mat.backbone = (m) => {
    const g = (k, d) => +(m[k] ?? (Mat.schema[m.model] || []).find(x => x[0] === k)?.[2] ?? d);
    if (m.model === 'IMKPeakOriented') { // backbone: elastic Ke → yield My → cap Mc at θy+θp → residual after θpc → zero at θu
      const side = (sg, sfx) => { const Ke = g('Ke'), My = g('Fy_' + sfx), Mc = My * g('FmaxFy_' + sfx), ty = My / Ke, tc = ty + g('dp_' + sfx), Mr = My * g('FresFy_' + sfx), tr = tc + g('dpc_' + sfx) * (1 - Mr / Mc), tu = Math.max(g('du_' + sfx), tr);
        return [[0, 0], [ty, My], [tc, Mc], [tr, Mr], [tu, Mr], [tu * 1.0001, 0]].map(([x, y]) => [sg * x, sg * y]); };
      const p = side(1, 'pos'), n = side(-1, 'neg');
      return { x: n.reverse().map(q => q[0]).concat(p.slice(1).map(q => q[0])), y: n.map(q => q[1]).concat(p.slice(1).map(q => q[1])) };
    }
    if (m.model === 'ModIMKPeakOriented') {
      const side = (sg, My, as, tp, tpc, res, tu) => { const K0 = g('K0'), ty = My / K0, Mc = My + as * K0 * tp, tc = ty + tp, tr = tc + tpc * (1 - res * My / Mc);
        return [[0, 0], [ty, My], [tc, Mc], [tr, res * My], [Math.max(tu, tr), res * My], [Math.max(tu, tr) * 1.0001, 0]].map(([x, y]) => [sg * x, sg * y]); };
      const p = side(1, g('My_Plus'), g('as_Plus'), g('theta_p_Plus'), g('theta_pc_Plus'), g('Res_Pos'), g('theta_u_Plus'));
      const n = side(-1, Math.abs(g('My_Neg')), g('as_Neg'), g('theta_p_Neg'), g('theta_pc_Neg'), g('Res_Neg'), g('theta_u_Neg'));
      return { x: n.reverse().map(q => q[0]).concat(p.slice(1).map(q => q[0])), y: n.map(q => q[1]).concat(p.slice(1).map(q => q[1])) };
    }
    if (m.model === 'Pinching4') {
      const P = [1, 2, 3, 4].map(i => [g('ePd' + i), g('ePf' + i)]), N = [4, 3, 2, 1].map(i => [g('eNd' + i), g('eNf' + i)]);
      const pts = N.concat([[0, 0]], P); return { x: pts.map(q => q[0]), y: pts.map(q => q[1]) };
    }
    if (m.model === 'MultiLinear') { const d = Mat.uniax(m); const v = d.args, f = m.type === 'Uniaxial' ? 1 : 1000, pts = [[0, 0]];
      for (let i = 0; i + 1 < v.length; i += 2) pts.push([v[i], v[i + 1] / f]); const neg = pts.slice(1).map(([x, y]) => [-x, -y]).reverse(); const all = neg.concat(pts); return { x: all.map(q => q[0]), y: all.map(q => q[1]) }; }
    return null;
  };

  // initial stiffness of a (force-deformation) material, used to split hinge rotation into elastic + plastic parts
  Mat.k0 = (m) => {
    if (!m) return 0; const d = Mat.uniax(m), a = d.args, f = m.type === 'Uniaxial' ? 1 : 1000;
    switch (d.type) {
      case 'ModIMKPeakOriented': case 'IMKPeakOriented': return a[0];
      case 'Hysteretic': return a[0] / (a[1] || 1);
      case 'Pinching4': return a[0] / (a[1] || 1);
      case 'MultiLinear': return a[1] / (a[0] || 1);
      case 'BoucWen': return a[1];
      case 'ElasticPP': case 'Elastic': case 'ENT': return a[0];
      case 'Steel01': case 'Steel02': return a[1];
      case 'SteelMPF': return a[2];
      default: return (m.E || 0) * f;
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
