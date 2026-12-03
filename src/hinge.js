/* OpenSees Studio — plastic-hinge acceptance criteria (IO / LS / CP) and ETABS-style hinge states.
   Default values follow ASCE/SEI 41 (RC beams & columns: ASCE 41-17 Tables 10-7/10-8; steel beams: ASCE 41-13 Table 9-6,
   compact sections, primary components). They are starting values: check them against the standard for each member. */
(function (G) {
  const OS = G.OS;
  const H = OS.Hinge = {};
  // ETABS colour convention for hinge states
  H.levels = [['A', '#9aa4b2', 'elastic'], ['B', '#e040fb', 'yield (θp > 0)'], ['IO', '#1f4fff', '≥ IO'], ['LS', '#00b8d9', '≥ LS'], ['CP', '#16a34a', '≥ CP'], ['C', '#eab308', '≥ a (past the peak, strength drop → D)'], ['E', '#dc2626', '≥ b (collapse)']];
  H.color = Object.fromEntries(H.levels.map(([k, c]) => [k, c]));
  H.YIELD_TOL = 2e-4; // rad: plastic rotation above this counts as yielded (B)
  H.classify = (tp, ac) => {
    if (!ac) return 'A'; tp = Math.abs(tp); let lv = 'A', best = -1;
    [['B', H.YIELD_TOL], ['IO', ac.IO], ['LS', ac.LS], ['CP', ac.CP], ['C', ac.a], ['E', ac.b]].forEach(([k, v], i) => { if (v > 0 && tp >= v && v >= best) { lv = k; best = v; } });
    return lv;
  };
  H.types = ['Auto', 'RC-Beam', 'RC-Column', 'Steel-Beam', 'User', 'None'];
  const rc = s => s.shape === 'RectRC' || s.shape === 'CircRC';
  const plasticZ = (s) => { const mm = 1e-3;
    if (s.shape === 'ISteel') { const d = s.d * mm, bf = s.bf * mm, tf = s.tf * mm, tw = s.tw * mm; return bf * tf * (d - tf) + tw * (d - 2 * tf) ** 2 / 4; }
    if (s.shape === 'Box') { const d = s.d * mm, b = s.b * mm, t = s.t * mm; return b * t * (d - t) + 2 * t * (d - 2 * t) ** 2 / 4; }
    if (s.shape === 'Pipe') { const ro = s.D * mm / 2, ri = ro - s.t * mm; return 4 / 3 * (ro ** 3 - ri ** 3); }
    const p = OS.secProps(s); return 1.12 * p.I3 / ((s.h || s.d || s.D || 400) * mm / 2);
  };
  H.criteria = (s, M, kind) => {
    let t = s.acType || 'Auto';
    if (t === 'None') return null;
    if (t === 'Auto') t = rc(s) ? (kind === 'Column' ? 'RC-Column' : 'RC-Beam') : ['ISteel', 'Box', 'Pipe'].includes(s.shape) ? 'Steel-Beam' : 'User';
    if (t === 'User') return { src: 'User', IO: +(s.acIO ?? 0.01), LS: +(s.acLS ?? 0.02), CP: +(s.acCP ?? 0.03), a: +(s.acA ?? s.acCP ?? 0.03), b: +(s.acB ?? 0.05) };
    if (t === 'RC-Beam') return { src: 'ASCE 41-17 Table 10-7 (beam, condition i, conforming ties, ρ−ρ′≈0, low shear)', IO: 0.010, LS: 0.025, CP: 0.05, a: 0.025, b: 0.05 };
    if (t === 'RC-Column') {
      const mat = OS.matByName(M, s.mat) || {}, rb = OS.matByName(M, s.rebarMat) || {};
      const Nr = +(s.acNr ?? 0.1), rho = Math.max(1e-4, +(s.acRho ?? 0.005)), Vr = +(s.acVr ?? 0.8), fc = mat.fc || 30, fyt = rb.fy || 420;
      const a = Math.max(0, 0.042 - 0.043 * Nr + 0.63 * rho - 0.023 * Vr);
      const b = Math.max(a, 0.5 / (5 + Nr / 0.8 / rho * fc / fyt) - 0.01);
      return { src: `ASCE 41-17 Eq. 10-3/10-4 & Table 10-8 (column; P/Agf'c=${Nr}, ρt=${rho}, Vy/Vo=${Vr})`, IO: Math.min(0.15 * a, 0.005), LS: 0.5 * b, CP: 0.7 * b, a, b };
    }
    if (t === 'Steel-Beam') {
      const mat = OS.matByName(M, s.mat) || {}, fy = (mat.fy || 250) * 1000, E = (mat.E || 200000) * 1000, L = +(s.acL ?? 6), I = OS.secProps(s).I3;
      const ty = plasticZ(s) * fy * L / (6 * E * I);
      return { src: `ASCE 41-13 Table 9-6 (compact steel beam, primary; θy=${ty.toFixed(4)} rad, L=${L} m)`, IO: ty, LS: 6 * ty, CP: 8 * ty, a: 9 * ty, b: 11 * ty };
    }
    return null;
  };
})(typeof window !== 'undefined' ? window : globalThis);
