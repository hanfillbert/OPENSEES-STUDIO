/* OpenSees Studio — data model, defaults, templates, section properties
   Units: geometry m, force kN, mass ton (kN·s²/m), material strength/modulus MPa,
   section dimensions mm, unit weight kN/m³, area loads kN/m², line loads kN/m. */
(function (G) {
  const OS = G.OS = G.OS || {};
  const TOL = 1e-4;

  OS.uid = (() => { let n = 0; return (p) => p + (++n).toString(36) + Date.now().toString(36).slice(-3); })();
  OS.clone = (o) => JSON.parse(JSON.stringify(o));

  // ---------- default libraries ----------
  OS.defaultMaterials = () => ([
    { name: 'fc30', type: 'Concrete', model: 'Concrete02', fc: 30, E: 25743, nu: 0.2, gamma: 24, ec0: 0.002, ecu: 0.0035, ftRatio: 0.1, lambda: 0.1 },
    { name: 'fc25', type: 'Concrete', model: 'Concrete02', fc: 25, E: 23500, nu: 0.2, gamma: 24, ec0: 0.002, ecu: 0.0035, ftRatio: 0.1, lambda: 0.1 },
    { name: 'BJTS420', type: 'Rebar', model: 'Steel02', fy: 420, fu: 525, E: 200000, nu: 0.3, gamma: 78.5, b: 0.01, R0: 18, cR1: 0.925, cR2: 0.15 },
    { name: 'BJ41', type: 'Steel', model: 'Steel02', fy: 250, fu: 410, E: 200000, nu: 0.3, gamma: 78.5, b: 0.01, R0: 18, cR1: 0.925, cR2: 0.15 },
  ]);

  OS.defaultFrameSections = () => ([
    { name: 'K400x400', shape: 'RectRC', mat: 'fc30', rebarMat: 'BJTS420', b: 400, h: 400, cover: 40, nbH: 4, nbB: 4, dia: 19, tie: 10, behavior: 'Fiber', confK: 1.3, mod: { A: 1, I2: 0.7, I3: 0.7, J: 1 } },
    { name: 'B300x500', shape: 'RectRC', mat: 'fc30', rebarMat: 'BJTS420', b: 300, h: 500, cover: 40, nbH: 2, nbB: 3, dia: 16, tie: 10, behavior: 'Elastic', confK: 1.2, mod: { A: 1, I2: 0.35, I3: 0.35, J: 1 } },
    { name: 'WF400x200', shape: 'ISteel', mat: 'BJ41', d: 400, bf: 200, tf: 13, tw: 8, behavior: 'Elastic', mod: { A: 1, I2: 1, I3: 1, J: 1 } },
  ]);

  OS.defaultShellSections = () => ([
    { name: 'Slab120', kind: 'Slab', model: 'Shell', t: 120, mat: 'fc30', mod: 0.25 },
    { name: 'SlabMembrane', kind: 'Slab', model: 'Membrane', t: 120, mat: 'fc30', mod: 1, dist: 'two' },
    { name: 'Wall250', kind: 'Wall', model: 'ShellElastic', t: 250, mat: 'fc30', rebarMat: 'BJTS420', rhoV: 0.0025, rhoH: 0.0025, mod: 0.7 },
  ]);

  OS.defaultLinks = () => ([
    { name: 'SpringLinear', dofs: [
      { on: true, type: 'Linear', k: 1e5, fy: 0, b: 0, gap: 0 }, { on: true, type: 'Linear', k: 1e5, fy: 0, b: 0, gap: 0 }, { on: true, type: 'Linear', k: 1e6, fy: 0, b: 0, gap: 0 },
      { on: false, type: 'Linear', k: 0, fy: 0, b: 0, gap: 0 }, { on: false, type: 'Linear', k: 0, fy: 0, b: 0, gap: 0 }, { on: false, type: 'Linear', k: 0, fy: 0, b: 0, gap: 0 }] },
    { name: 'IsolatorBilinear', dofs: [
      { on: true, type: 'Bilinear', k: 2e4, fy: 150, b: 0.1, gap: 0 }, { on: true, type: 'Bilinear', k: 2e4, fy: 150, b: 0.1, gap: 0 }, { on: true, type: 'Linear', k: 2e6, fy: 0, b: 0, gap: 0 },
      { on: false, type: 'Linear', k: 0, fy: 0, b: 0, gap: 0 }, { on: false, type: 'Linear', k: 0, fy: 0, b: 0, gap: 0 }, { on: false, type: 'Linear', k: 0, fy: 0, b: 0, gap: 0 }] },
  ]);

  OS.defaultPatterns = () => ([
    { name: 'Dead', type: 'Dead', sw: 1 },
    { name: 'SIDL', type: 'SuperDead', sw: 0 },
    { name: 'Live', type: 'Live', sw: 0 },
    { name: 'EQX', type: 'Quake', sw: 0 },
    { name: 'EQY', type: 'Quake', sw: 0 },
  ]);

  // SNI 1726:2019 §6.2 site coefficients (Tabel 6 Fa, Tabel 7 Fv; the values follow ASCE 7-16 Tables 11.4-1/-2 with the Site Class E row of
  // Stewart & Seyhan 2013), linear interpolation between columns. SF → site-specific analysis (null). Returns flags for the cases that
  // need a site-specific study (SE with SS ≥ 1.0 or S1 ≥ 0.2 under the source tables' footnotes).
  OS.SITE = {
    Ss: [0.25, 0.5, 0.75, 1.0, 1.25, 1.5], S1: [0.1, 0.2, 0.3, 0.4, 0.5, 0.6],
    Fa: { SA: [0.8, 0.8, 0.8, 0.8, 0.8, 0.8], SB: [0.9, 0.9, 0.9, 0.9, 0.9, 0.9], SC: [1.3, 1.3, 1.2, 1.2, 1.2, 1.2], SD: [1.6, 1.4, 1.2, 1.1, 1.0, 1.0], SE: [2.4, 1.7, 1.3, 1.1, 0.9, 0.8] },
    Fv: { SA: [0.8, 0.8, 0.8, 0.8, 0.8, 0.8], SB: [0.8, 0.8, 0.8, 0.8, 0.8, 0.8], SC: [1.5, 1.5, 1.5, 1.5, 1.5, 1.4], SD: [2.4, 2.2, 2.0, 1.9, 1.8, 1.7], SE: [4.2, 3.3, 2.8, 2.4, 2.2, 2.0] },
  };
  OS.siteSpectrum = (cls, SS, S1, risk = 'II') => {
    const T = OS.SITE, ip = (X, Y, x) => x <= X[0] ? Y[0] : x >= X[X.length - 1] ? Y[Y.length - 1] : (() => { for (let i = 1; i < X.length; i++) if (x <= X[i]) return Y[i - 1] + (Y[i] - Y[i - 1]) * (x - X[i - 1]) / (X[i] - X[i - 1]); })();
    if (!T.Fa[cls]) return { cls, siteSpecific: true, note: 'Site class SF: a site-specific response analysis is required (SNI 1726:2019).' };
    const Fa = ip(T.Ss, T.Fa[cls], SS), Fv = ip(T.S1, T.Fv[cls], S1), SMS = Fa * SS, SM1 = Fv * S1, SDS = 2 / 3 * SMS, SD1 = 2 / 3 * SM1;
    const iv = risk === 'IV', kS = SDS < 0.167 ? 'A' : SDS < 0.33 ? (iv ? 'C' : 'B') : SDS < 0.5 ? (iv ? 'D' : 'C') : 'D', k1 = SD1 < 0.067 ? 'A' : SD1 < 0.133 ? (iv ? 'C' : 'B') : SD1 < 0.2 ? (iv ? 'D' : 'C') : 'D';
    let KDS = kS > k1 ? kS : k1; if (S1 >= 0.75) KDS = iv ? 'F' : 'E';
    const flags = []; if (cls === 'SE' && (SS >= 1.0 || S1 >= 0.2)) flags.push('Site class SE with SS ≥ 1.0 g or S1 ≥ 0.2 g: the code tables ask for a site-specific analysis unless an exception applies.');
    if (cls === 'SD' && S1 >= 0.2) flags.push('Site class SD with S1 ≥ 0.2 g: check whether a site-specific ground-motion analysis is required (or the exception for T ≤ Ts with the equivalent lateral force).');
    return { cls, SS, S1, Fa, Fv, SMS, SM1, SDS, SD1, T0: 0.2 * SD1 / SDS, Ts: SD1 / SDS, KDS, KDSs: kS, KDS1: k1, flags };
  };
  // SNI 1726:2019 §7.8 equivalent lateral force (identical to ASCE 7-16 §12.8). o: { SDS, SD1, S1, TL, R, Ie, sys, hn (m), T (s, 0 = use Ta), W (kN) }
  // Ta = Ct·hn^x (Table 18), T ≤ Cu·Ta (Table 17), Cs = SDS/(R/Ie) ≤ SD1/(T·R/Ie) (T ≤ TL) or SD1·TL/(T²·R/Ie), ≥ 0.044·SDS·Ie ≥ 0.01, and ≥ 0.5·S1/(R/Ie) when S1 ≥ 0.6 g;
  // k = 1 (T ≤ 0.5 s), 2 (T ≥ 2.5 s), linear between (§7.8.3)
  OS.eqStatic = (o) => {
    const sys = o.sys || '', [Ct, x] = /^RC-(SMF|IMF|OMF)$/.test(sys) ? [0.0466, 0.9] : /^S-(SMF|IMF|OMF)$/.test(sys) ? [0.0724, 0.8] : /^S-(EBF|BRBF)$/.test(sys) ? [0.0731, 0.75] : [0.0488, 0.75];
    const SD1 = +o.SD1, Cu = SD1 >= 0.4 ? 1.4 : SD1 <= 0.1 ? 1.7 : (() => { const t = [[0.1, 1.7], [0.15, 1.6], [0.2, 1.5], [0.3, 1.4], [0.4, 1.4]]; for (let i = 1; i < t.length; i++) if (SD1 <= t[i][0]) return t[i - 1][1] + (t[i][1] - t[i - 1][1]) * (SD1 - t[i - 1][0]) / (t[i][0] - t[i - 1][0]); return 1.4; })();
    const Ta = Ct * Math.pow(o.hn, x), CuTa = Cu * Ta, T = o.T > 0 ? Math.min(o.T, CuTa) : Ta, RI = o.R / (o.Ie || 1), TL = o.TL || 6;
    const Cs0 = o.SDS / RI, CsMax = T <= TL ? SD1 / (T * RI) : SD1 * TL / (T * T * RI), CsMin = Math.max(0.044 * o.SDS * (o.Ie || 1), 0.01, (o.S1 || 0) >= 0.6 ? 0.5 * o.S1 / RI : 0);
    const Cs = Math.max(Math.min(Cs0, CsMax), CsMin), k = T <= 0.5 ? 1 : T >= 2.5 ? 2 : 1 + (T - 0.5) / 2;
    return { Ct, x, Ta, Cu, CuTa, T, Cs0, CsMax, CsMin, Cs, k, V: Cs * (o.W || 0) };
  };
  // SNI 1726:2019 design spectrum (in g)
  OS.sniSpectrum = (SDS, SD1, TL) => {
    const T0 = 0.2 * SD1 / SDS, Ts = SD1 / SDS;
    const T = [], Sa = [];
    for (let t = 0; t <= Math.max(6, TL + 2) + 1e-9; t += (t < 1 ? 0.02 : 0.1)) {
      let s;
      if (t < T0) s = SDS * (0.4 + 0.6 * t / T0);
      else if (t <= Ts) s = SDS;
      else if (t <= TL) s = SD1 / t;
      else s = SD1 * TL / (t * t);
      T.push(+t.toFixed(3)); Sa.push(+s.toFixed(5));
    }
    return { T, Sa };
  };

  OS.defaultFunctions = () => {
    const sp = OS.sniSpectrum(0.8, 0.5, 6);
    // synthetic demo ground motion (sine-modulated), 10 s @ 0.01 s, PGA ~0.3 g
    const dt = 0.01, vals = [];
    for (let i = 0; i < 1000; i++) {
      const t = i * dt;
      const env = t < 2 ? t / 2 : (t < 6 ? 1 : Math.exp(-(t - 6) / 1.5));
      vals.push(+(0.3 * env * (0.6 * Math.sin(2 * Math.PI * 1.6 * t) + 0.4 * Math.sin(2 * Math.PI * 3.7 * t + 0.7))).toFixed(5));
    }
    return [
      { name: 'RS-SNI', type: 'RS', SDS: 0.8, SD1: 0.5, TL: 6, T: sp.T, Sa: sp.Sa },
      { name: 'GM-Demo', type: 'TH', dt, values: vals, units: 'g' },
    ];
  };

  OS.defaultCases = () => ([
    { name: 'DEAD', type: 'LinearStatic', loads: [{ pat: 'Dead', sf: 1 }] },
    { name: 'SIDL', type: 'LinearStatic', loads: [{ pat: 'SIDL', sf: 1 }] },
    { name: 'LIVE', type: 'LinearStatic', loads: [{ pat: 'Live', sf: 1 }] },
    { name: 'MODAL', type: 'Modal', nModes: 12 },
    { name: 'RSX', type: 'ResponseSpectrum', func: 'RS-SNI', dir: 'X', scale: 1.0, nModes: 12, method: 'CQC', damping: 0.05 },
    { name: 'RSY', type: 'ResponseSpectrum', func: 'RS-SNI', dir: 'Y', scale: 1.0, nModes: 12, method: 'CQC', damping: 0.05 },
    { name: 'GRAV-NL', type: 'NonlinearStatic', loads: [{ pat: 'Dead', sf: 1 }, { pat: 'SIDL', sf: 1 }, { pat: 'Live', sf: 0.25 }], steps: 10 },
    { name: 'PUSH-X', type: 'Pushover', prev: 'GRAV-NL', dir: 'X', pattern: 'Modal', target: 0.02, steps: 200 },
    { name: 'NLTHA-X', type: 'TimeHistory', prev: 'GRAV-NL', func: 'GM-Demo', dir: 'X', scale: 1.0, dt: 0.01, steps: 1000, damping: 0.05 },
  ]);

  OS.defaultCombos = () => ([
    { name: '1.4D', type: 'Linear', items: [{ c: 'DEAD', sf: 1.4 }, { c: 'SIDL', sf: 1.4 }] },
    { name: '1.2D+1.6L', type: 'Linear', items: [{ c: 'DEAD', sf: 1.2 }, { c: 'SIDL', sf: 1.2 }, { c: 'LIVE', sf: 1.6 }] },
    { name: '1.2D+1L+RSX', type: 'Linear', items: [{ c: 'DEAD', sf: 1.2 }, { c: 'SIDL', sf: 1.2 }, { c: 'LIVE', sf: 1 }, { c: 'RSX', sf: 1 }, { c: 'RSY', sf: 0.3 }] },
    { name: 'ENVELOPE', type: 'Envelope', items: [{ c: '1.4D', sf: 1 }, { c: '1.2D+1.6L', sf: 1 }, { c: '1.2D+1L+RSX', sf: 1 }] },
  ]);

  OS.newEmptyModel = () => ({
    version: 1, name: 'Model1',
    grids: { x: [], y: [] }, stories: [{ name: 'Base', elev: 0 }],
    materials: OS.defaultMaterials(), frameSections: OS.defaultFrameSections(),
    shellSections: OS.defaultShellSections(), links: OS.defaultLinks(),
    nodes: [], frames: [], areas: [], linkEls: [],
    patterns: OS.defaultPatterns(),
    loads: { nodal: [], frame: [], area: [] },
    functions: OS.defaultFunctions(),
    massSource: { selfWeight: true, patterns: [{ pat: 'SIDL', sf: 1 }, { pat: 'Live', sf: 0.3 }], dirs: [true, true, false] },
    cases: OS.defaultCases(), combos: OS.defaultCombos(),
    diaphragms: {},
    settings: { meshSize: 1.0, pdelta: true, g: 9.81, intPts: 5, rigidK: 1e9, loadSeg: 8, snaps: 30 },
    monitors: [],
  });

  // ---------- geometry helpers ----------
  OS.findNode = (M, x, y, z) => M.nodes.find(n => Math.abs(n.x - x) < TOL && Math.abs(n.y - y) < TOL && Math.abs(n.z - z) < TOL);
  OS.getNode = (M, x, y, z) => {
    let n = OS.findNode(M, x, y, z);
    if (!n) { n = { id: OS.uid('n'), x: +x, y: +y, z: +z, restraint: [0, 0, 0, 0, 0, 0] }; M.nodes.push(n); }
    return n;
  };
  OS.nodeById = (M, id) => M.nodes.find(n => n.id === id);
  OS.addFrame = (M, a, b, sec, kind) => {
    if (a.id === b.id) return null;
    const ex = M.frames.find(f => (f.i === a.id && f.j === b.id) || (f.i === b.id && f.j === a.id));
    if (ex) { ex.sec = sec; ex.kind = kind || ex.kind; return ex; }
    const f = { id: OS.uid('f'), i: a.id, j: b.id, sec, kind: kind || OS.guessKind(a, b), angle: 0, rel: { i: [0, 0, 0], j: [0, 0, 0] } };
    M.frames.push(f); return f;
  };
  OS.guessKind = (a, b) => {
    const dz = Math.abs(b.z - a.z), dh = Math.hypot(b.x - a.x, b.y - a.y);
    if (dh < TOL) return 'Column';
    if (dz < TOL) return 'Beam';
    return 'Brace';
  };
  OS.addArea = (M, nodes, sec, kind) => {
    const ids = nodes.map(n => n.id);
    const key = ids.slice().sort().join('|');
    const ex = M.areas.find(a => a.nodes.slice().sort().join('|') === key);
    if (ex) { ex.sec = sec; return ex; }
    const a = { id: OS.uid('a'), nodes: ids, sec, kind };
    M.areas.push(a); return a;
  };
  OS.cleanOrphans = (M) => {
    const used = new Set();
    M.frames.forEach(f => { used.add(f.i); used.add(f.j); });
    M.areas.forEach(a => a.nodes.forEach(n => used.add(n)));
    M.linkEls.forEach(l => { used.add(l.i); used.add(l.j); });
    M.loads.nodal.forEach(l => used.add(l.node));
    M.nodes = M.nodes.filter(n => used.has(n.id) || n.restraint.some(v => v) || n.spring);
    const fids = new Set(M.frames.map(f => f.id)), aids = new Set(M.areas.map(a => a.id));
    M.loads.frame = M.loads.frame.filter(l => fids.has(l.frame));
    M.loads.area = M.loads.area.filter(l => aids.has(l.area));
  };

  OS.storyElevs = (M) => M.stories.map(s => s.elev);
  OS.sortStories = (M) => M.stories.sort((a, b) => a.elev - b.elev);

  // ---------- section properties (SI: m) ----------
  OS.matByName = (M, n) => M.materials.find(m => m.name === n);
  OS.secProps = (s) => {
    // returns A, I3 (strong, about local z, depth along local y), I2 (about local y), J  in m^2/m^4
    const mm = 1e-3;
    let A = 0, I3 = 0, I2 = 0, J = 0, outline = [];
    if (s.shape === 'PolyRC') {
      const g = OS.polyGeom(s); if (g) { A = g.A * mm * mm; I3 = g.I3 * mm ** 4; I2 = g.I2 * mm ** 4; J = A ** 4 / (40 * (I3 + I2)); } // J: Saint-Venant approximation for solid sections
    } else if (s.shape === 'RectRC' || s.shape === 'Rect') {
      const b = s.b * mm, h = s.h * mm;
      A = b * h; I3 = b * h ** 3 / 12; I2 = h * b ** 3 / 12;
      const a = Math.max(b, h), c = Math.min(b, h);
      J = a * c ** 3 * (1 / 3 - 0.21 * (c / a) * (1 - c ** 4 / (12 * a ** 4)));
    } else if (s.shape === 'CircRC' || s.shape === 'Circ') {
      const r = s.D * mm / 2; A = Math.PI * r * r; I3 = I2 = Math.PI * r ** 4 / 4; J = 2 * I3;
    } else if (s.shape === 'ISteel') {
      const d = s.d * mm, bf = s.bf * mm, tf = s.tf * mm, tw = s.tw * mm, hw = d - 2 * tf;
      A = 2 * bf * tf + hw * tw;
      I3 = (bf * d ** 3 - (bf - tw) * hw ** 3) / 12;
      I2 = 2 * tf * bf ** 3 / 12 + hw * tw ** 3 / 12;
      J = (2 * bf * tf ** 3 + hw * tw ** 3) / 3;
    } else if (s.shape === 'Box') {
      const d = s.d * mm, b = s.b * mm, t = s.t * mm;
      A = b * d - (b - 2 * t) * (d - 2 * t);
      I3 = (b * d ** 3 - (b - 2 * t) * (d - 2 * t) ** 3) / 12;
      I2 = (d * b ** 3 - (d - 2 * t) * (b - 2 * t) ** 3) / 12;
      J = 2 * t * ((b - t) * (d - t)) ** 2 / ((b - t) + (d - t));
    } else if (s.shape === 'Pipe') {
      const ro = s.D * mm / 2, ri = ro - s.t * mm;
      A = Math.PI * (ro * ro - ri * ri); I3 = I2 = Math.PI * (ro ** 4 - ri ** 4) / 4; J = 2 * I3;
    } else if (s.shape === 'General') {
      A = s.A; I3 = s.I3; I2 = s.I2; J = s.J;
    }
    return { A, I3, I2, J };
  };

  // rebar layout for RC sections, coordinates (y,z) in mm, y along depth h
  // free-form RC section ('PolyRC'): outline "y z; y z; …" and bars "y z d; …" in mm (local 2 = y up, local 3 = z)
  OS.parsePairs = (txt, n = 2) => String(txt || '').split(/[;\n]+/).map(r => r.trim().split(/[\s,]+/).map(Number)).filter(r => r.length >= n && r.slice(0, n).every(isFinite));
  OS.polyGeom = (s) => {
    const P = OS.parsePairs(s.pts).map(r => [r[0], r[1]]); if (P.length < 3) return null;
    let A = 0, Sy = 0, Sz = 0;
    P.forEach((p, i) => { const q = P[(i + 1) % P.length], c = p[0] * q[1] - q[0] * p[1]; A += c / 2; Sy += (p[0] + q[0]) * c / 6; Sz += (p[1] + q[1]) * c / 6; });
    const yc = Sy / A, zc = Sz / A, sg = Math.sign(A) || 1, Q = P.map(([y, z]) => [y - yc, z - zc]);
    let Izz = 0, Iyy = 0; // Izz: about local z (strong, depth along y) ; Iyy: about local y
    Q.forEach((p, i) => { const q = Q[(i + 1) % Q.length], c = p[0] * q[1] - q[0] * p[1]; Izz += (p[0] * p[0] + p[0] * q[0] + q[0] * q[0]) * c / 12; Iyy += (p[1] * p[1] + p[1] * q[1] + q[1] * q[1]) * c / 12; });
    return { pts: Q, A: Math.abs(A), I3: Math.abs(Izz), I2: Math.abs(Iyy), yc, zc, sg };
  };
  // bars with their areas: [[y, z, Ab(mm²)]] in mm
  OS.rebarBars = (s) => {
    if (s.shape === 'PolyRC') { const g = OS.polyGeom(s); if (!g) return []; return OS.parsePairs(s.bars, 3).map(([y, z, d]) => [y - g.yc, z - g.zc, Math.PI * d * d / 4]); }
    const Ab = Math.PI * (s.dia || 0) ** 2 / 4; return OS.rebarLayout(s).map(([y, z]) => [y, z, Ab]);
  };
  // grid fibers of a polygon (m), flagged core when farther than 'cover' (m) from the outline
  OS.polyFibers = (s, cell) => {
    const g = OS.polyGeom(s); if (!g) return [];
    const mm = 1e-3, Q = g.pts.map(([y, z]) => [y * mm, z * mm]), cov = (s.cover || 40) * mm;
    const ys = Q.map(p => p[0]), zs = Q.map(p => p[1]), y0 = Math.min(...ys), y1 = Math.max(...ys), z0 = Math.min(...zs), z1 = Math.max(...zs);
    cell = cell || Math.max(y1 - y0, z1 - z0) / 30; const ny = Math.max(4, Math.ceil((y1 - y0) / cell)), nz = Math.max(4, Math.ceil((z1 - z0) / cell)), dy = (y1 - y0) / ny, dz = (z1 - z0) / nz;
    const inside = (y, z) => { let c = false; for (let i = 0, j = Q.length - 1; i < Q.length; j = i++) { const [yi, zi] = Q[i], [yj, zj] = Q[j]; if ((zi > z) !== (zj > z) && y < (yj - yi) * (z - zi) / (zj - zi) + yi) c = !c; } return c; };
    const dist = (y, z) => Math.min(...Q.map((p, i) => { const q = Q[(i + 1) % Q.length], vy = q[0] - p[0], vz = q[1] - p[1], L2 = vy * vy + vz * vz || 1, t = Math.max(0, Math.min(1, ((y - p[0]) * vy + (z - p[1]) * vz) / L2)); return Math.hypot(y - p[0] - t * vy, z - p[1] - t * vz); }));
    const out = [];
    for (let i = 0; i < ny; i++) for (let j = 0; j < nz; j++) { const y = y0 + (i + 0.5) * dy, z = z0 + (j + 0.5) * dz; if (inside(y, z)) out.push({ y, z, A: dy * dz, core: dist(y, z) > cov }); }
    return out;
  };
  OS.rebarLayout = (s) => {
    const bars = [];
    if (s.shape === 'PolyRC') return OS.rebarBars(s).map(([y, z]) => [y, z]);
    if (s.shape === 'RectRC') {
      const yc = s.h / 2 - s.cover - s.tie - s.dia / 2, zc = s.b / 2 - s.cover - s.tie - s.dia / 2;
      const nB = Math.max(2, s.nbB | 0), nH = Math.max(2, s.nbH | 0);
      // beams designed with different top / bottom bars: nbTop at +y (local 2 = top), nbBot at −y; otherwise nbB on both faces
      const nTop = +s.nbTop > 0 ? Math.max(2, s.nbTop | 0) : nB, nBot = +s.nbBot > 0 ? Math.max(2, s.nbBot | 0) : nB;
      if (nTop === nB && nBot === nB) for (let k = 0; k < nB; k++) { const z = -zc + 2 * zc * k / (nB - 1); bars.push([yc, z]); bars.push([-yc, z]); }   // same order as before 1.8
      else { for (let k = 0; k < nTop; k++) bars.push([yc, -zc + 2 * zc * k / (nTop - 1)]); for (let k = 0; k < nBot; k++) bars.push([-yc, -zc + 2 * zc * k / (nBot - 1)]); }
      // optional second layer (beams): nbTop2 / nbBot2 bars, centre distance db + max(25 mm, db) inside the outer layer (§25.2.2)
      const y2 = yc - s.dia - Math.max(25, s.dia), n2T = Math.max(0, s.nbTop2 | 0), n2B = Math.max(0, s.nbBot2 | 0);
      const row = (n, y) => { for (let k = 0; k < n; k++) bars.push([y, n === 1 ? 0 : -zc + 2 * zc * k / (n - 1)]); };
      if (n2T) row(n2T, y2); if (n2B) row(n2B, -y2);
      for (let k = 1; k < nH - 1; k++) { const y = -yc + 2 * yc * k / (nH - 1); bars.push([y, zc]); bars.push([y, -zc]); }
    } else if (s.shape === 'CircRC') {
      const r = s.D / 2 - s.cover - s.tie - s.dia / 2, n = Math.max(4, s.nbars | 0);
      for (let k = 0; k < n; k++) { const t = 2 * Math.PI * k / n; bars.push([r * Math.cos(t), r * Math.sin(t)]); }
    }
    return bars;
  };

  // ---------- templates (ETABS-like "New Model Initialization") ----------
  OS.templateModel = (o) => {
    const M = OS.newEmptyModel();
    o = Object.assign({ nx: 3, ny: 3, dx: 6, dy: 6, ns: 4, h1: 4, h: 3.5, slab: 'Slab120', walls: 'core', colSec: 'K400x400', beamSec: 'B300x500', wallSec: 'Wall250', base: 'Fixed' }, o || {});
    const L = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    M.grids.x = Array.from({ length: o.nx + 1 }, (_, i) => ({ id: L[i] || ('X' + i), c: +(i * o.dx).toFixed(4) }));
    M.grids.y = Array.from({ length: o.ny + 1 }, (_, i) => ({ id: String(i + 1), c: +(i * o.dy).toFixed(4) }));
    M.stories = [{ name: 'Base', elev: 0 }];
    let z = 0;
    for (let s = 1; s <= o.ns; s++) { z += (s === 1 ? o.h1 : o.h); M.stories.push({ name: 'Story' + s, elev: +z.toFixed(4) }); M.diaphragms['Story' + s] = true; }
    const xs = M.grids.x.map(g => g.c), ys = M.grids.y.map(g => g.c);
    const cx = Math.floor(o.nx / 2), cy = Math.floor(o.ny / 2);
    const isCore = (i, j) => o.walls === 'core' && o.nx >= 2 && o.ny >= 2 && (i === cx || i === cx + 1) && (j === cy || j === cy + 1) && false;
    for (let s = 1; s < M.stories.length; s++) {
      const z0 = M.stories[s - 1].elev, z1 = M.stories[s].elev;
      xs.forEach((x, i) => ys.forEach((y, j) => {
        if (isCore(i, j)) return;
        OS.addFrame(M, OS.getNode(M, x, y, z0), OS.getNode(M, x, y, z1), o.colSec, 'Column');
      }));
      for (let j = 0; j < ys.length; j++) for (let i = 0; i < xs.length - 1; i++)
        OS.addFrame(M, OS.getNode(M, xs[i], ys[j], z1), OS.getNode(M, xs[i + 1], ys[j], z1), o.beamSec, 'Beam');
      for (let i = 0; i < xs.length; i++) for (let j = 0; j < ys.length - 1; j++)
        OS.addFrame(M, OS.getNode(M, xs[i], ys[j], z1), OS.getNode(M, xs[i], ys[j + 1], z1), o.beamSec, 'Beam');
      if (o.slab && o.slab !== 'none') {
        for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < ys.length - 1; j++) {
          OS.addArea(M, [OS.getNode(M, xs[i], ys[j], z1), OS.getNode(M, xs[i + 1], ys[j], z1), OS.getNode(M, xs[i + 1], ys[j + 1], z1), OS.getNode(M, xs[i], ys[j + 1], z1)], o.slab, 'Slab');
        }
      }
      if (o.walls === 'core' && o.nx >= 1 && o.ny >= 1) {
        // core walls on two opposite sides of the central bay (in Y direction lines) + one along X
        const i0 = cx > 0 ? cx - (o.nx % 2 === 0 ? 1 : 0) : 0, j0 = cy > 0 ? cy - (o.ny % 2 === 0 ? 1 : 0) : 0;
        const xa = xs[Math.min(i0, xs.length - 2)], xb = xs[Math.min(i0, xs.length - 2) + 1];
        const ya = ys[Math.min(j0, ys.length - 2)], yb = ys[Math.min(j0, ys.length - 2) + 1];
        const W = (p, q) => OS.addArea(M, [OS.getNode(M, p[0], p[1], z0), OS.getNode(M, q[0], q[1], z0), OS.getNode(M, q[0], q[1], z1), OS.getNode(M, p[0], p[1], z1)], o.wallSec, 'Wall');
        W([xa, ya], [xa, yb]); W([xb, ya], [xb, yb]);
      } else if (o.walls === 'perimeter') {
        const W = (p, q) => OS.addArea(M, [OS.getNode(M, p[0], p[1], z0), OS.getNode(M, q[0], q[1], z0), OS.getNode(M, q[0], q[1], z1), OS.getNode(M, p[0], p[1], z1)], o.wallSec, 'Wall');
        const xm = Math.floor((xs.length - 1) / 2), ym = Math.floor((ys.length - 1) / 2);
        W([xs[xm], ys[0]], [xs[xm + 1], ys[0]]); W([xs[xm], ys[ys.length - 1]], [xs[xm + 1], ys[ys.length - 1]]);
        W([xs[0], ys[ym]], [xs[0], ys[ym + 1]]); W([xs[xs.length - 1], ys[ym]], [xs[xs.length - 1], ys[ym + 1]]);
      }
    }
    // base restraints
    M.nodes.filter(n => Math.abs(n.z) < TOL).forEach(n => { n.restraint = o.base === 'Pinned' ? [1, 1, 1, 0, 0, 0] : [1, 1, 1, 1, 1, 1]; });
    // default loads: SIDL 1.5 kN/m², Live 2.5 kN/m² on slabs; perimeter beam wall load 7 kN/m
    M.areas.filter(a => a.kind === 'Slab').forEach(a => {
      M.loads.area.push({ area: a.id, pat: 'SIDL', q: 1.5 });
      M.loads.area.push({ area: a.id, pat: 'Live', q: 2.5 });
    });
    const xmax = xs[xs.length - 1], ymax = ys[ys.length - 1];
    M.frames.filter(f => f.kind === 'Beam').forEach(f => {
      const a = OS.nodeById(M, f.i), b = OS.nodeById(M, f.j);
      const onEdge = (Math.abs(a.y) < TOL && Math.abs(b.y) < TOL) || (Math.abs(a.y - ymax) < TOL && Math.abs(b.y - ymax) < TOL) ||
        (Math.abs(a.x) < TOL && Math.abs(b.x) < TOL) || (Math.abs(a.x - xmax) < TOL && Math.abs(b.x - xmax) < TOL);
      if (onEdge) M.loads.frame.push({ frame: f.id, pat: 'SIDL', dir: 'Gravity', w: 7 });
    });
    // equivalent static lateral loads at roof-level masters are generated in analysis via Quake patterns if user adds; leave empty
    M.name = o.name || 'Model1';
    return M;
  };

  OS.validateModel = (M) => {
    const w = [];
    if (!M.frames.length && !M.areas.length) w.push('Model has no elements.');
    if (!M.nodes.some(n => n.restraint.some(v => v)) && !M.nodes.some(n => n.spring)) w.push('No supports (restraints or springs) defined.');
    const fs = new Set(M.frameSections.map(s => s.name)), ss = new Set(M.shellSections.map(s => s.name));
    M.frames.forEach(f => { if (!fs.has(f.sec)) w.push(`Frame uses undefined section "${f.sec}".`); });
    M.areas.forEach(a => { if (a.kind !== 'Opening' && !ss.has(a.sec)) w.push(`Area uses an undefined section: "${a.sec}".`); if (a.nodes.length < 3) w.push('Some areas have fewer than 3 points.'); });
    const pats = new Set(M.patterns.map(p => p.name));
    M.cases.forEach(c => (c.loads || []).forEach(l => { if (!pats.has(l.pat)) w.push(`Case ${c.name}: unknown load pattern ${l.pat}.`); }));
    const cn = new Set(M.cases.map(c => c.name));
    M.cases.forEach(c => { if (c.prev && !cn.has(c.prev)) w.push(`Case ${c.name}: previous case ${c.prev} not found.`); });
    const fn = new Set(M.functions.map(f => f.name));
    M.cases.forEach(c => { if (c.func && !fn.has(c.func)) w.push(`Case ${c.name}: function ${c.func} not found.`); });
    return [...new Set(w)];
  };
})(typeof window !== 'undefined' ? window : globalThis);
