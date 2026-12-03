/* OpenSees Studio — section tools: Mander confinement, bilinear moment–curvature, automatic IMK hinge parameters
   (Haselton & Deierlein 2008, PEER 2007/08; checked coefficients noted in the dialog). */
(function (G) {
  const OS = G.OS, h = OS.h;
  const A = () => OS.App, M = () => OS.App.M;
  const btn = (t, fn, cls) => h('button', { class: 'btn ' + (cls || ''), onclick: fn }, t);
  const ST = OS.SecTools = {};

  // Mander et al. (1988): fcc' from the effective lateral confining stress (rectangular hoops or circular spirals)
  ST.mander = (s, Mdl) => OS.Mat.mander(s, Mdl); // moved to the material library (used by the analysis)

  // bilinear idealisation of a monotonic M–φ curve: secant through 0.75·Mmax, equal area up to φu (M ≥ 0.8·Mmax after the peak)
  ST.bilinearMC = (x, y) => {
    const ab = y.map(Math.abs), X = x.map(Math.abs), iPk = ab.indexOf(Math.max(...ab)), Mmax = ab[iPk];
    let iu = ab.length - 1; for (let i = iPk; i < ab.length; i++) if (ab[i] < 0.8 * Mmax) { iu = i - 1; break; }
    const k75 = ab.findIndex(v => v >= 0.75 * Mmax); const phi75 = X[k75 - 1] + (0.75 * Mmax - ab[k75 - 1]) / Math.max(1e-12, ab[k75] - ab[k75 - 1]) * (X[k75] - X[k75 - 1]);
    const Ke = 0.75 * Mmax / phi75, phiu = X[iu], Mu = ab[iu];
    let area = 0; for (let i = 1; i <= iu; i++) area += (X[i] - X[i - 1]) * (ab[i] + ab[i - 1]) / 2;
    const b_ = phiu / 2 - Mu / (2 * Ke), My = (area - phiu * Mu / 2) / b_; // Vy² terms cancel (same algebra as the pushover idealisation)
    return { My, phiy: My / Ke, EIeff: Ke, phiu, Mu, mu: phiu / (My / Ke), Mmax };
  };

  // Haselton & Deierlein (2008) RC column/beam lumped-plasticity parameters (MPa units, cunits = 1)
  ST.haselton = (p) => {
    const { nu, rhoSh, rho, fc, fy, s, db, d, LsH, asl = 1 } = p, sn = (s / db) * Math.sqrt(fy / 100);
    const thp = 0.12 * (1 + 0.55 * asl) * 0.16 ** nu * (0.02 + 40 * rhoSh) ** 0.43 * 0.54 ** (0.01 * fc) * 0.66 ** (0.1 * sn) * 2.27 ** (10 * rho);
    const thpc = Math.min(0.10, 0.76 * 0.031 ** nu * (0.02 + 40 * rhoSh) ** 1.02);
    const McMy = 1.25 * 0.89 ** nu * 0.91 ** (0.01 * fc), lam = 170.7 * 0.27 ** nu * 0.10 ** (s / d);
    const EIr = Math.max(0.2, Math.min(0.6, -0.07 + 0.59 * nu + 0.07 * LsH));
    return { thp, thpc, McMy, lam, EIr, sn };
  };

  // same procedure as Section Tools › 3 (fiber M–φ → bilinear → Haselton & Deierlein 2008 → IMK spring), usable from scripts.
  // t: { nu: P/(Ag f'c), sTie (mm), legsX, L (member length, m), n (stiffness factor, 10), thu (rad), axis 'z'|'y' }
  // Steel W-beam plastic hinge (IMKPeakOriented) from the section: θp, θpc, Λ from the regressions of Lignos & Krawinkler (2011)
  // for "other-than-RBS" and RBS beams (d in mm, Fy in MPa: (d/533), (Fy/355); Fy taken as the expected Ry·Fy; L/d with L = shear span = L/2);
  // effective yield My* = 1.1·Mpe, Mc/My = 1.1, residual 0.3·My (Lignos et al. 2019, ATC-114 / NIST GCR 17-917-46 recommendations for RBS,
  // also used here for the other connections); Mpe = Ry·Fy·Z with Z = Z_RBS = Zx − 2c·tf·(d − tf) at an RBS (AISC 358-16 §5.8).
  // Spring stiffness Ke = (n+1)·6EI/L as for the RC hinges (elastic element modified by (n+1)/n). OpenSees Lamda = Λ·θp (Et = Lamda·My).
  // t: { L member length (m), Lb unbraced length (m), n, thu }
  ST.imkSteel = (Mdl, o, t) => {
    const mat = OS.matByName(Mdl, o.mat) || {}, Fy = +mat.fy || 250, E = +mat.E || 200000, Ry = +mat.Ry || (Fy <= 250 ? 1.5 : 1.1), Fye = Ry * Fy;
    const g = OS.Design && OS.Design.steelGeo(o); if (!g || g.type !== 'I') return { error: 'automatic steel hinges need an ISteel (W / H) section' };
    const rbs = o.conn === 'RBS', c = rbs ? (+o.rbsC || 0.2) * g.bf : 0, Z = g.Zx - 2 * c * g.tf * (g.d - g.tf);
    const L = (+t.L || 6) * 1000, Lb = (+t.Lb || +t.L || 6) * 1000, n = +t.n || 10, thu = +t.thu || 0.2;
    const htw = g.hw / g.tw, bft = g.lamF, lry = Lb / g.ry, Ld = (L / 2) / g.d, dd = g.d / 533, ff = Fye / 355;
    const thp = rbs ? 0.19 * htw ** -0.314 * bft ** -0.1 * lry ** -0.185 * Ld ** 0.113 * dd ** -0.76 * ff ** -0.07
      : 0.318 * htw ** -0.55 * bft ** -0.345 * lry ** -0.023 * Ld ** 0.09 * dd ** -0.33 * ff ** -0.13;
    const thpc = rbs ? 9.52 * htw ** -0.513 * bft ** -0.863 * lry ** -0.108 * ff ** -0.36
      : 7.5 * htw ** -0.61 * bft ** -0.71 * lry ** -0.11 * dd ** -0.161 * ff ** -0.32;
    const Lam = rbs ? 585 * htw ** -1.14 * bft ** -0.632 * lry ** -0.205 * ff ** -0.391 : 536 * htw ** -1.26 * bft ** -0.525 * lry ** -0.13 * ff ** -0.291;
    const Mpe = Fye * Z / 1e6, My = 1.1 * Mpe, EI = E * 1000 * g.Ix * 1e-12, K0 = (n + 1) * 6 * EI / (L / 1000), Lm = +(Lam * thp).toFixed(5);
    const r5 = v => +v.toFixed(5);
    return { info: { rbs, Z, Mpe, My, thp, thpc, Lam, htw, bft, lry, Ld, Ry, Fye },
      mat: { type: 'Uniaxial', model: 'IMKPeakOriented', E: +K0.toFixed(1), Ke: +K0.toFixed(1), dp_pos: r5(thp), dpc_pos: r5(thpc), du_pos: thu, Fy_pos: +My.toFixed(2), FmaxFy_pos: 1.1, FresFy_pos: 0.3,
        dp_neg: r5(thp), dpc_neg: r5(thpc), du_neg: thu, Fy_neg: +My.toFixed(2), FmaxFy_neg: 1.1, FresFy_neg: 0.3,
        Lamda_S: Lm, Lamda_C: Lm, Lamda_A: Lm, Lamda_K: Lm, c_S: 1, c_C: 1, c_A: 1, c_K: 1, D_pos: 1, D_neg: 1 },
      mod: +((n + 1) / n).toFixed(4) };
  };
  ST.imk = (Mdl, o, t) => {
    const p = OS.secProps(o), mat = OS.matByName(Mdl, o.mat) || {}, fc = mat.fc || 30, rbm = OS.matByName(Mdl, o.rebarMat) || {};
    const P = -(+t.nu) * p.A * fc * 1000, phiMax = 0.12 / ((o.h || o.d || o.D || 500) / 1000);
    const mc = OS.Mat.momentCurvature(Mdl, o, P, t.axis || 'z', phiMax, 'mono', 1); if (!mc || mc.error) return { error: (mc && mc.error) || 'M–φ failed' };
    const bl = ST.bilinearMC(mc.x, mc.y), EIg = ((t.axis || 'z') === 'z' ? p.I3 : p.I2) * (mat.E || 25000) * 1000;
    const bars = OS.rebarBars(o), Asl = bars.reduce((a, b) => a + b[2], 0), dmm = (o.h || o.D || 500), bw = (o.b || o.D || 300);
    const rhoSh = (+t.legsX || 2) * Math.PI * (o.tie || 10) ** 2 / 4 / (bw * +t.sTie);
    const hz = ST.haselton({ nu: +t.nu, rhoSh, rho: Asl / (p.A * 1e6), fc, fy: rbm.fy || 420, s: +t.sTie, db: o.dia || 19, d: dmm - (o.cover || 40), LsH: +t.L / 2 / (dmm / 1000) });
    const n = +t.n || 10, EI = hz.EIr * EIg, K0 = (n + 1) * 6 * EI / +t.L;
    const asMem = (hz.McMy - 1) * bl.My / (hz.thp * 6 * EI / +t.L), asSpr = asMem / (1 + n * (1 - asMem)), L_ = hz.lam * (bl.My / (6 * EI / +t.L));
    const thu = +t.thu || 0.2;
    // IMKPeakOriented (current OpenSees): spring stiffness Ke = (n+1)·6EI/L, plastic rotations θp, θpc from Haselton; Mc/My; residual 0.2·My
    const Lm = +L_.toFixed(4);
    return { bl, hz, mat: { type: 'Uniaxial', model: 'IMKPeakOriented', E: +K0.toFixed(1), Ke: +K0.toFixed(1), dp_pos: +hz.thp.toFixed(5), dpc_pos: +hz.thpc.toFixed(5), du_pos: thu, Fy_pos: +bl.My.toFixed(2), FmaxFy_pos: +hz.McMy.toFixed(4), FresFy_pos: 0.2,
      dp_neg: +hz.thp.toFixed(5), dpc_neg: +hz.thpc.toFixed(5), du_neg: thu, Fy_neg: +bl.My.toFixed(2), FmaxFy_neg: +hz.McMy.toFixed(4), FresFy_neg: 0.2,
      Lamda_S: Lm, Lamda_C: Lm, Lamda_A: Lm, Lamda_K: Lm, c_S: 1, c_C: 1, c_A: 1, c_K: 1, D_pos: 1, D_neg: 1 }, asSpr,
      mod: +(hz.EIr * (n + 1) / n).toFixed(4) };
  };

  OS.Dlg.sectionTools = (o) => {
    const Mdl = M(), D = OS.Dlg, rc = ['RectRC', 'CircRC', 'PolyRC'].includes(o.shape);
    const p = OS.secProps(o), mat = OS.matByName(Mdl, o.mat) || {}, fc = mat.fc || 30;
    const t = o._tools = o._tools || { sTie: o.sTie || 100, legsX: o.legsX || 2, legsY: o.legsY || 2, esu: 0.09, nu: +(o.acNr ?? 0.1), L: 3.5, n: 10, thu: 0.2, axis: 'z' };
    const out = h('div'), cv = h('canvas', { class: 'prev', style: { height: '240px' } });
    const run = () => {
      out.innerHTML = '';
      // 1. Mander
      if (rc && o.shape !== 'PolyRC') {
        Object.assign(o, { sTie: +t.sTie, legsX: +t.legsX, legsY: +t.legsY, esu: +t.esu });
        const md = ST.mander(o, Mdl);
        out.append(h('h4', {}, '1 · Confined concrete (Mander 1988)'), h('table', { class: 't' }, ...[['ke (confinement effectiveness)', md.ke.toFixed(3)], ['ρs = ρx + ρy', md.rhoS.toFixed(4)], ["effective fl'", md.fl.toFixed(2) + ' MPa'], ["f'cc / f'c = K", `${md.fcc.toFixed(1)} / ${md.fc} = ${md.K.toFixed(3)}`], ['εcc', md.ecc.toFixed(4)], ['εcu (Priestley 1.4ρs fyh εsu/fcc)', md.ecu.toFixed(4)]].map(([a, b]) => h('tr', {}, h('td', {}, a), h('td', {}, b)))),
          btn('Use K = ' + md.K.toFixed(3) + ' for the core', () => { o.confK = +md.K.toFixed(3); A().changed(); run(); A().toast('Confinement factor applied'); }, 'pri'));
      }
      // 2. bilinear M–φ at the chosen axial load
      const P = -(+t.nu) * p.A * fc * 1000, phiMax = 0.12 / ((o.h || o.d || o.D || 500) / 1000);
      const mc = OS.Mat.momentCurvature(Mdl, o, P, t.axis, phiMax, 'mono', 1);
      if (!mc || mc.error) { out.append(h('div', { class: 'note' }, 'M–φ cannot be computed for this section: ' + ((mc && mc.error) || ''))); return; }
      const bl = ST.bilinearMC(mc.x, mc.y), EIg = (t.axis === 'z' ? p.I3 : p.I2) * (mat.E || 25000) * 1000;
      OS.Plot(cv, [{ x: mc.x.map(Math.abs), y: mc.y.map(Math.abs), name: 'M–φ (fiber, P = ' + P.toFixed(0) + ' kN)', color: '#1663c7' }, { x: [0, bl.phiy, bl.phiu], y: [0, bl.My, bl.Mu], name: 'Bilinear ideal', color: '#d9480f', dash: [5, 3] }], { xl: 'φ (1/m)', yl: 'M (kNm)' });
      out.append(h('h4', {}, '2 · Bilinear idealization of M–φ'), cv, h('table', { class: 't' }, ...[['My', bl.My.toFixed(1) + ' kNm'], ['φy', bl.phiy.toExponential(3) + ' 1/m'], ['φu (M ≥ 0.8 Mmaks)', bl.phiu.toExponential(3) + ' 1/m'], ['Daktilitas kurvatur μφ', bl.mu.toFixed(2)], ['EIeff = My/φy', bl.EIeff.toFixed(0) + ' kNm²'], ['EIeff / EIg', (bl.EIeff / EIg).toFixed(3)]].map(([a, b]) => h('tr', {}, h('td', {}, a), h('td', {}, b)))),
        h('div', { class: 'small muted' }, 'Elastic stiffness = secant at 0.75·Mmax; My from equal area up to φu. ' + (o.behavior !== 'Fiber' ? '' : 'For Fiber sections EIeff is for information only.')),
        btn('Use EIeff/EIg as the I33/I22 modifier', () => { o.mod = o.mod || {}; const r_ = +(bl.EIeff / EIg).toFixed(3); if (t.axis === 'z') o.mod.I3 = r_; else o.mod.I2 = r_; A().changed(); A().toast('Modifier applied'); }));
      // 3. IMK parameters (RC)
      if (rc) {
        const rbm = OS.matByName(Mdl, o.rebarMat) || {}, bars = OS.rebarBars(o), Asl = bars.reduce((a, b) => a + b[2], 0), dmm = (o.h || o.D || 500), bw = (o.b || o.D || 300);
        const rhoSh = (+t.legsX) * Math.PI * (o.tie || 10) ** 2 / 4 / (bw * +t.sTie), hz = ST.haselton({ nu: +t.nu, rhoSh, rho: Asl / (p.A * 1e6), fc, fy: rbm.fy || 420, s: +t.sTie, db: o.dia || 19, d: dmm - (o.cover || 40), LsH: +t.L / 2 / (dmm / 1000) });
        const EI = hz.EIr * EIg, n = +t.n, K0 = (n + 1) * 6 * EI / +t.L, thy = bl.My / K0 * (n + 1) / n; // spring stiffened by (n+1) (Ibarra & Krawinkler 2005), member yield rotation ≈ My·L/(6EI)
        const asMem = (hz.McMy - 1) * bl.My / (hz.thp * 6 * EI / +t.L) , asSpr = asMem / (1 + n * (1 - asMem));
        const L_ = hz.lam * (bl.My / (6 * EI / +t.L)); // Λ (OpenSees: E_t = Λ·My) = λ·θy
        const prm = { K0, as: asSpr, My: bl.My, thp: hz.thp, thpc: hz.thpc, Lam: L_, thu: +t.thu };
        out.append(h('h4', {}, '3 · Automatic IMK hinge parameters (Haselton & Deierlein 2008)'),
          h('table', { class: 't' }, ...[['ν = P/(Ag f′c)', (+t.nu).toFixed(3)], ['ρsh (loading direction)', rhoSh.toFixed(4)], ['sn = (s/db)√(fy/100)', hz.sn.toFixed(2)], ['EIy/EIg', hz.EIr.toFixed(3)], ['Mc/My', hz.McMy.toFixed(3)], ['θp (cap, plastis)', hz.thp.toFixed(4) + ' rad'], ['θpc', hz.thpc.toFixed(4) + ' rad'], ['λ (normalised energy)', hz.lam.toFixed(1)], ['K0 spring = (n+1)·6EIy/L', K0.toFixed(0) + ' kNm/rad'], ['as pegas (dikoreksi n)', asSpr.toFixed(4)], ['Λ = λ·θy', L_.toFixed(3)]].map(([a, b]) => h('tr', {}, h('td', {}, a), h('td', {}, b)))),
          h('div', { class: 'small muted' }, `Equations: θcap,pl = 0.12(1+0.55asl)(0.16)^ν(0.02+40ρsh)^0.43(0.54)^(0.01f′c)(0.66)^(0.1sn)(2.27)^(10ρ); θpc = 0.76(0.031)^ν(0.02+40ρsh)^1.02 ≤ 0.10; Mc/My = 1.25(0.89)^ν(0.91)^(0.01f′c); λ = 170.7(0.27)^ν(0.10)^(s/d); EIy/EIg = −0.07+0.59ν+0.07Ls/H (0.2–0.6). MPa units, asl = 1, ρ = total longitudinal ratio. My from the bilinear M–φ above. The elastic element uses EI·(n+1)/n so the member stiffness stays EIy. Check against PEER report 2007/08 before assessment use.`),
          btn('Use these values as this section’s automatic hinge', () => {
            const nm = 'IMK_' + o.name, rr = ST.imk(Mdl, o, t); if (rr.error) return OS.say(rr.error);
            Mdl.materials = Mdl.materials.filter(x => x.name !== nm); Mdl.materials.push(Object.assign({ name: nm }, rr.mat));
            o.behavior = 'Hinge'; o.hingeSrc = 'Automatic IMK from this section'; o.hingeMat = nm; o.mod = o.mod || {}; o.mod.I3 = o.mod.I2 = rr.mod;
            Object.assign(o, { hinNu: +t.nu, hinL: +t.L, hinN: +t.n || 10, hinThu: +t.thu || 0.2, hinAxis: t.axis || 'z', sTie: +t.sTie, legsX: +t.legsX || 2 }); Mdl.materials.find(x => x.name === nm).autoFrom = o.name;
            A().changed(); A().toast('Material ' + nm + ' created; the section now uses lumped hinges'); void prm;
          }, 'pri'));
      }
    };
    const frm = D.form(t, [['nu', 'Axial ratio ν = P/(Ag f′c)', 'num'], ['axis', 'Bending axis', 'select', ['z', 'y']], ...(rc ? [['sTie', 'Tie spacing s', 'num', 'mm'], ['legsX', 'Tie legs ⊥ b', 'num'], ['legsY', 'Tie legs ⊥ h', 'num'], ['esu', 'εsu of ties', 'num'], ['L', 'Member length L', 'num', 'm'], ['n', 'n factor (Ibarra-Krawinkler)', 'num'], ['thu', 'θu (ultimate rotation)', 'num', 'rad']] : [])], () => run());
    D.open('Section Tools — ' + o.name, h('div', {}, frm, out), [btn('Back to the section', () => D.frameSections(o.name)), btn('Close', () => D.close(), 'pri')], '820px');
    setTimeout(run, 30);
  };
})(typeof window !== 'undefined' ? window : globalThis);
