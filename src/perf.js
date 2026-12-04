/* OpenSees Studio — performance tools on top of the results:
   IDA curves & lognormal fragility, ASCE 41-17 coefficient-method target displacement on a pushover curve,
   residual drift / peak floor acceleration profiles, and merging of IDA parts run in parallel. */
(function (G) {
  const OS = G.OS, h = OS.h;
  const A = () => OS.App;
  const btn = (t, fn, cls) => h('button', { class: 'btn ' + (cls || ''), onclick: fn }, t);
  const PF = OS.Perf = {};
  const pal = ['#1663c7', '#d9480f', '#2b8a3e', '#7048e8', '#c2255c', '#0c8599', '#e67700', '#495057', '#5c940d', '#862e9c'];

  // standard normal CDF (Abramowitz–Stegun 7.1.26, |error| < 1.5e-7)
  PF.Phi = (x) => { const t = 1 / (1 + 0.3275911 * Math.abs(x) / Math.SQRT2), y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x / 2); return x >= 0 ? (1 + y) / 2 : (1 - y) / 2; };

  // merge IDA results computed in several processes (--part=k/N)
  PF.mergeIda = (parts) => {
    const base = JSON.parse(JSON.stringify(parts[0])); const ida = base.ida;
    parts.slice(1).forEach(p => Object.entries(p.ida.records).forEach(([k, r]) => { ida.records[k].pts.push(...r.pts); }));
    Object.values(ida.records).forEach(r => r.pts.sort((a, b) => a[0] - b[0]));
    base.msg = Object.values(ida.records).reduce((a, r) => a + r.pts.length, 0) + ' analyses (' + parts.length + ' processes)'; base.ok = parts.every(p => p.ok);
    return base;
  };

  // IM capacity of one record for an EDP threshold: first crossing on the IDA curve (collapse counts as exceeding)
  PF.capacity = (pts, thr) => {
    let prev = [0, 0];
    for (const [im, d, , col] of pts) {
      const dd = col ? Infinity : d;
      if (dd >= thr) { if (!isFinite(dd)) return im; const t = (thr - prev[1]) / Math.max(1e-12, dd - prev[1]); return prev[0] + t * (im - prev[0]); }
      prev = [im, d];
    }
    return null; // not reached within the IM levels (censored)
  };
  PF.fragility = (ida, ds) => ds.map(({ name, v }) => {
    const caps = Object.values(ida.records).map(r => v === 'collapse' ? (r.pts.find(p => p[3]) || [null])[0] : PF.capacity(r.pts, v));
    const got = caps.filter(x => x > 0), lnx = got.map(Math.log);
    if (got.length < 2) return { name, v, n: got.length, N: caps.length };
    const mu = lnx.reduce((a, b) => a + b, 0) / lnx.length, beta = Math.sqrt(lnx.reduce((a, b) => a + (b - mu) ** 2, 0) / (lnx.length - 1));
    return { name, v, n: got.length, N: caps.length, theta: Math.exp(mu), beta, caps };
  });
  PF.defaultDS = () => [{ name: 'IO (drift 1%)', v: 0.01 }, { name: 'LS (drift 2%)', v: 0.02 }, { name: 'CP (drift 4%)', v: 0.04 }, { name: 'Collapse', v: 'collapse' }];

  // chart data hooks used by OS.Post.chartData
  PF.chartData = (c, R) => {
    const r = R.cases[c.key] || {};
    if (c.kind === 'ida' && r.ida) {
      const sers = Object.entries(r.ida.records).map(([nm, rr], k) => ({ name: nm, x: [0].concat(rr.pts.map(p => p[3] ? Math.max(p[1], c.xmax || 0.1) : p[1])), y: [0].concat(rr.pts.map(p => p[0])), color: pal[k % pal.length] }));
      const marks = []; Object.values(r.ida.records).forEach(rr => rr.pts.filter(p => p[3]).slice(0, 1).forEach(p => marks.push({ x: c.xmax || 0.1, y: p[0], lv: 'E' })));
      return { title: `IDA curves — ${c.key}`, xl: 'Max story drift', yl: r.ida.im === 'Sa' ? `Sa(T1=${r.ida.T1}s) (g)` : 'PGA (g)', series: sers, marks, refs: (c.ds || PF.defaultDS()).filter(d => d.v !== 'collapse').map(d => ({ axis: 'x', v: d.v, label: d.name })) };
    }
    if (c.kind === 'fragility' && r.ida) {
      const F = PF.fragility(r.ida, c.ds || PF.defaultDS()), mx = Math.max(...r.ida.levels) * 1.3, xs = Array.from({ length: 80 }, (_, i) => mx * (i + 1) / 80);
      const sers = F.filter(f => f.theta).map((f, k) => ({ name: `${f.name}: θ=${f.theta.toFixed(3)} g, β=${f.beta.toFixed(2)} (${f.n}/${f.N})`, x: xs, y: xs.map(x => PF.Phi(Math.log(x / f.theta) / f.beta)), color: pal[k % pal.length] }));
      F.filter(f => f.caps).forEach((f, k) => { const cs = f.caps.filter(x => x > 0).sort((a, b) => a - b); sers.push({ name: f.name + ' (empiris)', x: cs, y: cs.map((_, i) => (i + 0.5) / f.N), color: pal[k % pal.length], dash: [2, 3], pts: true }); });
      if (!sers.length) sers.push({ name: 'No DS limit is exceeded at these IM levels — add higher IM levels', x: [0], y: [0] });
      return { title: `Fragility curves (lognormal) — ${c.key}`, xl: r.ida.im === 'Sa' ? 'Sa(T1) (g)' : 'PGA (g)', yl: 'P(DS ≥ ds | IM)', series: sers };
    }
    if (c.kind === 'storyval') {
      const st = (R.model.stories || []).slice().sort((a, b) => a.z - b.z), lab = { residualDrift: 'Drift residual', pfa: 'Peak floor acceleration (g)', driftEnv: 'Max story drift' };
      const sers = (c.cases || []).map((k, i) => { const rr = R.cases[k]; const o = rr && rr[c.q]; if (!o) return null; return { name: k, x: st.map(s => o[s.name] || 0), y: st.map(s => s.z), color: pal[i % pal.length] }; }).filter(Boolean);
      return { title: `${lab[c.q] || c.q} per story`, xl: lab[c.q] || c.q, yl: 'Elevation (m)', series: sers, profile: true, refs: c.refs || [] };
    }
    return null;
  };

  // ---------- FEMA P695 collapse margin from an IDA (C2) ----------
  // ŜCT = counted median of the record collapse intensities (records that never collapse count as above the last IM level);
  // SMT = MCE spectral acceleration at the IDA period = 1.5 × design spectrum (SNI 1726 / ASCE 7: SMS = 1.5·SDS, SM1 = 1.5·SD1);
  // CMR = ŜCT / SMT; μT = δu / δy,eff from a pushover, δy,eff = C0·(Vmax/W)·(g/4π²)·max(T, T1)², δu at 0.8·Vmax after the peak;
  // ACMR = SSF·CMR (SSF from P695 Tables 7-1a/7-1b, entered by the user — verify); βTOT = √(βRTR² + βDR² + βTD² + βMDL²),
  // βRTR = 0.1 + 0.1·μT ≤ 0.4 (verify); quality ratings A…D → 0.10 / 0.20 / 0.35 / 0.50; acceptable ACMRx% = exp(−Φ⁻¹(x)·βTOT)
  // (P695 Table 7-3 rounds βTOT; the lognormal values here reproduce it, e.g. βTOT 0.60 → 2.16 / 1.66).
  PF.QR = { A: 0.10, B: 0.20, C: 0.35, D: 0.50 };
  PF.p695Defaults = () => ({ ida: '', push: '', T: 0, C0: 1.0, SSF: 1.0, qDR: 'B', qTD: 'C', qMDL: 'B', pass10: true });
  PF.collapseIMs = (ida) => Object.values(ida.records).map(r => { const p = r.pts.find(q => q[3]); return p ? p[0] : Infinity; });
  PF.countedMedian = (xs) => { const a = xs.slice().sort((p, q) => p - q), n = a.length; if (!n) return null; return n % 2 ? a[(n - 1) / 2] : (a[n / 2 - 1] + a[n / 2]) / 2; };
  PF.muT = (curve, W, T, T1, C0) => {
    const D = curve.disp.map(Math.abs), V = curve.shear.map(Math.abs); if (D.length < 3 || !(W > 0)) return null;
    let k = 0; V.forEach((v, i) => { if (v > V[k]) k = i; }); const Vmax = V[k];
    let du = D[D.length - 1], reached = false; for (let i = k + 1; i < V.length; i++) if (V[i] <= 0.8 * Vmax) { const t = (V[i - 1] - 0.8 * Vmax) / Math.max(1e-12, V[i - 1] - V[i]); du = D[i - 1] + t * (D[i] - D[i - 1]); reached = true; break; }
    const Tm = Math.max(T || 0, T1 || 0), dy = C0 * (Vmax / W) * (9.80665 / (4 * Math.PI * Math.PI)) * Tm * Tm;
    return { Vmax, du, dy, mu: du / Math.max(1e-12, dy), reached };
  };
  PF.zInv = (p) => { let lo = -8, hi = 8; for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2; if (PF.Phi(m) < p) lo = m; else hi = m; } return (lo + hi) / 2; };
  PF.p695 = (R, M, o) => {
    o = Object.assign(PF.p695Defaults(), o || {}); const ik = o.ida && R.cases[o.ida] && R.cases[o.ida].ida ? o.ida : Object.keys(R.cases).find(k => R.cases[k].ida);
    if (!ik) return null; const ida = R.cases[ik].ida, T1 = ida.T1, T = +o.T || T1, se = (M.settings || {}).seismic || {};
    if (!(se.SDS > 0 && se.SD1 > 0)) return { error: 'Set SDS and SD1 (Define › Seismic Design Data) for SMT.' };
    const sp = OS.sniSpectrum(se.SDS, se.SD1, 6), sa = (() => { const X = sp.T, Y = sp.Sa; if (T <= X[0]) return Y[0]; for (let i = 1; i < X.length; i++) if (T <= X[i]) return Y[i - 1] + (Y[i] - Y[i - 1]) * (T - X[i - 1]) / (X[i] - X[i - 1]); return Y[Y.length - 1]; })();
    const SMT = 1.5 * sa, cims = PF.collapseIMs(ida), SCT = PF.countedMedian(cims), nCol = cims.filter(isFinite).length;
    const fr = PF.fragility(ida, [{ name: 'Collapse', v: 'collapse' }])[0];
    const pk = o.push && R.cases[o.push] && R.cases[o.push].curve ? o.push : Object.keys(R.cases).find(k => R.cases[k].curve && R.cases[k].protocol !== 'cyclic');
    const mu = pk ? PF.muT(R.cases[pk].curve, (R.building || {}).W, T, T1, +o.C0 || 1) : null;
    const bRTR = mu ? Math.min(0.4, 0.1 + 0.1 * mu.mu) : 0.4, bTOT = Math.sqrt(bRTR ** 2 + PF.QR[o.qDR] ** 2 + PF.QR[o.qTD] ** 2 + PF.QR[o.qMDL] ** 2);
    const CMR = isFinite(SCT) ? SCT / SMT : null, ACMR = CMR != null ? CMR * (+o.SSF || 1) : null, A10 = Math.exp(-PF.zInv(0.10) * bTOT), A20 = Math.exp(-PF.zInv(0.20) * bTOT);
    return { ida: ik, push: pk, T, T1, SMT, SCT, nCol, N: cims.length, lnMedian: fr && fr.theta, lnBeta: fr && fr.beta, CMR, mu, SSF: +o.SSF || 1, ACMR, bRTR, bTOT, A10, A20,
      ok20: ACMR != null && ACMR >= A20, ok10: ACMR != null && ACMR >= A10 };
  };
  PF.p695Table = (R, M) => {
    const o = Object.assign(PF.p695Defaults(), (M.settings || {}).p695 || {}), q = R ? PF.p695(R, M, o) : null, f = (v, d = 3) => v == null || !isFinite(v) ? '—' : +(+v).toFixed(d);
    if (!q) return { head: [], rows: [], note: 'Needs an IDA case in the results (Define › Load Cases › IDA).' }; if (q.error) return { head: [], rows: [], note: q.error };
    const rows = [['IDA case / pushover case', `${q.ida} / ${q.push || '—'}`], ['Period of the IM, T (s) / T1 from eigen (s)', `${f(q.T)} / ${f(q.T1)}`], ['SMT = 1.5·Sa,design(T) (g)', f(q.SMT)],
      ['Records collapsed / total', `${q.nCol} / ${q.N}`], ['ŜCT counted median (g)', isFinite(q.SCT) ? f(q.SCT) : '> last IM level (fewer than half collapsed)'], ['Lognormal fit of collapse IM: median (g) / β', `${f(q.lnMedian)} / ${f(q.lnBeta)}`],
      ['CMR = ŜCT / SMT', f(q.CMR)], ['μT = δu / δy,eff', q.mu ? `${f(q.mu.mu, 2)} (δu ${f(q.mu.du, 4)} m${q.mu.reached ? '' : ' — 0.8·Vmax not reached, last point'}, δy,eff ${f(q.mu.dy, 4)} m, Vmax ${f(q.mu.Vmax, 1)} kN)` : '— (no pushover case)'],
      ['SSF (P695 Tables 7-1a / 7-1b, entered)', f(q.SSF, 2)], ['ACMR = SSF·CMR', f(q.ACMR)], ['βRTR / βDR / βTD / βMDL', `${f(q.bRTR, 2)} / ${PF.QR[o.qDR]} / ${PF.QR[o.qTD]} / ${PF.QR[o.qMDL]}`], ['βTOT', f(q.bTOT)],
      ['Acceptable ACMR 20 % / 10 %', `${f(q.A20, 2)} / ${f(q.A10, 2)}`], ['Check ACMR ≥ ACMR20% (each archetype)', q.ok20 ? 'OK' : 'NOT OK'], ['Check ACMR ≥ ACMR10% (performance-group average)', q.ok10 ? 'OK' : 'NOT OK']];
    return { head: ['Item', 'Value'], rows, note: 'FEMA P695 (2009) collapse assessment. SMT is taken at the IM period of the IDA (Sa(T1)); P695 uses T = Cu·Ta — set the IDA case period to Cu·Ta to follow it. SSF, βRTR = 0.1 + 0.1μT ≤ 0.4 and the quality ratings are user / program values to verify against P695 Ch. 7. P695 asks for the 22-pair far-field set (44 records).' };
  };
  PF.p695Dialog = () => {
    const App = A(), M = App.M, R = App.R, D = OS.Dlg; if (!R || !Object.values(R.cases).some(c => c.ida)) return OS.say('Run an IDA case first.');
    M.settings = M.settings || {}; const o = Object.assign(PF.p695Defaults(), M.settings.p695 || {}), out = h('div');
    const idas = Object.keys(R.cases).filter(k => R.cases[k].ida), pus = [''].concat(Object.keys(R.cases).filter(k => R.cases[k].curve)); if (!o.ida) o.ida = idas[0]; if (!o.push) o.push = pus[1] || '';
    const draw = () => { M.settings.p695 = Object.assign({}, o); const t = PF.p695Table(R, M); out.innerHTML = ''; const tb = h('table', { class: 't' }); t.rows.forEach(r => tb.append(h('tr', {}, h('td', { class: 'l' }, r[0]), h('td', {}, String(r[1]))))); out.append(tb, h('div', { class: 'note' }, t.note)); };
    const f = D.form(o, [['ida', 'IDA case', 'select', idas], ['push', 'Pushover case (for μT)', 'select', pus], ['T', 'Period T for SMT (0 = IDA T1)', 'num', 's'], ['C0', 'C0 (roof / SDOF displacement)', 'num', '(verify)'],
      ['SSF', 'Spectral shape factor SSF', 'num', 'P695 Table 7-1a / 7-1b'], ['qDR', 'Design requirements quality (βDR)', 'select', ['A', 'B', 'C', 'D']], ['qTD', 'Test data quality (βTD)', 'select', ['A', 'B', 'C', 'D']], ['qMDL', 'Model quality (βMDL)', 'select', ['A', 'B', 'C', 'D']]], () => draw());
    D.open('FEMA P695 Collapse Margin (IDA)', h('div', {}, f, out), [btn('Close', () => D.close(), 'pri')], '640px'); draw();
  };
  if (OS.Tables && OS.Tables.add) OS.Tables.add('Results', 'Structure Output', 'FEMA P695 collapse margin (IDA)', ({ R, m }) => PF.p695Table(R, m), { needsR: true });

  // ---------- ASCE 41-17 §7.4.3.3.2 coefficient method on a pushover curve ----------
  // δt = C0·C1·C2·Sa·Te²/(4π²)·g ; bilinear idealisation: Ke = secant at 0.6Vy, equal area up to the target (iterated)
  PF.bilinear = (D, V, dt) => {
    const n = D.findIndex(d => d >= dt); const iu = n < 0 ? D.length - 1 : n; const Du = D[iu], Vu = V[iu];
    let area = 0; for (let i = 1; i <= iu; i++) area += (D[i] - D[i - 1]) * (V[i] + V[i - 1]) / 2;
    let Vy = Math.max(...V.slice(0, iu + 1)) * 0.8;
    for (let it = 0; it < 60; it++) {
      const v6 = 0.6 * Vy, k6 = D.findIndex((d, i) => V[i] >= v6); if (k6 <= 0) break;
      const d6 = D[k6 - 1] + (v6 - V[k6 - 1]) / Math.max(1e-12, V[k6] - V[k6 - 1]) * (D[k6] - D[k6 - 1]), Ke = v6 / Math.max(1e-12, d6), Dy = Vy / Ke;
      // equal area: 0.5·Dy·Vy + (Du−Dy)·(Vy+Vu)/2 = area  →  solve for Vy with Dy = Vy/Ke
      const b_ = Du / 2 - Vu / (2 * Ke), c_ = Du * Vu / 2 - area; // the Vy² terms cancel: linear in Vy
      const Vn = b_ !== 0 ? -c_ / b_ : Vy; if (!isFinite(Vn) || Vn <= 0) break; if (Math.abs(Vn - Vy) < 1e-6 * Vy) { Vy = Vn; break; } Vy = 0.5 * (Vy + Vn);
    }
    const v6 = 0.6 * Vy, k6 = Math.max(1, D.findIndex((d, i) => V[i] >= v6)); const d6 = D[k6 - 1] + (v6 - V[k6 - 1]) / Math.max(1e-12, V[k6] - V[k6 - 1]) * (D[k6] - D[k6 - 1]);
    const Ke = v6 / d6, Dy = Vy / Ke, alpha1 = (Vu - Vy) / Math.max(1e-12, (Du - Dy) * Ke);
    return { Ke, Vy, Dy, Du, Vu, alpha1 };
  };
  PF.C0table = (ns) => ns <= 1 ? 1.0 : ns <= 2 ? 1.2 : ns <= 3 ? 1.2 : ns <= 5 ? 1.3 : 1.5; // shear building, triangular pattern (ASCE 41-17 Table 7-5, other buildings)
  PF.target = ({ D, V, W, T1, Sa, ns, a = 60, Cm = 1.0, C0 }) => {
    const g = 9.80665; C0 = C0 || PF.C0table(ns);
    let dt = D[D.length - 1] * 0.5, res = null;
    for (let it = 0; it < 40; it++) {
      const iPk = V.indexOf(Math.max(...V)), b = PF.bilinear(D, V, Math.max(dt, D[iPk])); // idealise at least up to the peak so Vy is the real yield strength
      const k1 = D.findIndex(d => d > 0), Ki = k1 > 0 ? V[k1] / D[k1] : b.Ke, Te = T1 * Math.sqrt(Ki / b.Ke);
      const mu = Math.max(1, Sa / (b.Vy / W) * Cm);
      const C1 = Te >= 1 ? 1 : Math.max(1, 1 + (mu - 1) / (a * Te * Te)), C2 = Te >= 0.7 ? 1 : 1 + ((mu - 1) / Te) ** 2 / 800;
      const dn = C0 * C1 * C2 * Sa * Te * Te / (4 * Math.PI ** 2) * g;
      res = { dt: dn, C0, C1, C2, Te, mu, Sa, b };
      if (Math.abs(dn - dt) < 1e-5) break; dt = Math.min(dn, D[D.length - 1]);
    }
    return res;
  };

  OS.Dlg.performancePoint = () => {
    const P = OS.Post, R = P.R; if (!R) return OS.say('Load results first.');
    const pus = Object.keys(R.cases).filter(k => R.cases[k].curve && R.cases[k].protocol !== 'cyclic'), rs = (A().M.functions || []).filter(f => f.type === 'RS');
    if (!pus.length) return OS.say('No monotonic pushover results.');
    const modal = Object.values(R.cases).find(r => r.modes); const T1 = modal ? modal.modes[0].T : 1.0;
    const o = { cas: pus[0], func: (rs[0] || {}).name || '', T1: +T1.toFixed(3), a: 60, Cm: 1.0, C0: 0 };
    const cv = h('canvas', { class: 'prev', style: { height: '300px' } }), out = h('div');
    const run = () => {
      const r = R.cases[o.cas], f = rs.find(x => x.name === o.func); out.innerHTML = '';
      if (!f) { out.append(h('div', { class: 'note' }, 'Choose a response spectrum (RS) function as the demand.')); return; }
      const D = r.curve.disp.map(Math.abs), V = r.curve.shear.map(Math.abs), W = R.building.W || 1, ns = Math.max(1, (R.model.stories || []).length - 1);
      const Sa = OS.lerpXY(f.T, f.Sa, +o.T1), res = PF.target({ D, V, W, T1: +o.T1, Sa, ns, a: +o.a, Cm: +o.Cm, C0: +o.C0 || null }), b = res.b;
      const over = res.dt > D[D.length - 1];
      const iT = D.findIndex(d => d >= res.dt);
      OS.Plot(cv, [{ x: D, y: V, name: 'Pushover curve', color: '#1663c7' }, { x: [0, b.Dy, b.Du], y: [0, b.Vy, b.Vu], name: 'Bilinear ideal (ASCE 41)', color: '#d9480f', dash: [5, 3] }, { x: [res.dt, res.dt], y: [0, Math.max(...V) * 1.05], name: 'Target δt', color: '#c92a2a' }], { xl: 'Roof displacement (m)', yl: 'Base shear (kN)' });
      const tb = h('table', { class: 't' }); [['Sa(T1) from ' + f.name, res.Sa.toFixed(3) + ' g'], ['Te', res.Te.toFixed(3) + ' s'], ['Vy / W', (b.Vy / W).toFixed(4)], ['Ke', b.Ke.toFixed(0) + ' kN/m'], ['μ_strength', res.mu.toFixed(2)], ['C0 · C1 · C2', `${res.C0.toFixed(2)} · ${res.C1.toFixed(3)} · ${res.C2.toFixed(3)}`], ['δt target', (res.dt * 1000).toFixed(1) + ' mm  (roof drift ' + (res.dt / (R.building.H || 1) * 100).toFixed(2) + '%)']].forEach(([k, v]) => tb.append(h('tr', {}, h('td', {}, k), h('td', {}, v))));
      out.append(tb, over ? h('div', { class: 'note' }, '⚠ The target lies beyond the end of the pushover curve: increase the pushover target displacement.') : '',
        !over && r.snaps ? btn('Show the structure (hinges) at the performance point', () => { const xs = r.snaps.map(s => Math.abs(s.x)); let k = xs.findIndex(x => x >= res.dt); if (k < 0) k = xs.length - 1; OS.Dlg.close(); P.setCase(o.cas); P.st.step = k; P.st.hinges = true; P.refresh(); P.syncStepBar(); }, 'pri') : '',
        h('div', { class: 'small muted' }, 'ASCE 41-17 §7.4.3.3.2 coefficient method: δt = C0·C1·C2·Sa·Te²/(4π²)·g. The curve is idealized bilinear (Ke = secant at 0.6Vy, equal area). C0 from the table (shear building, triangular pattern) when 0; a = 130/60/30 for site classes A–B / C / D–F; Cm from Table 7-4. Te ≈ T1 (initial stiffness taken as effective). Check against the standard before assessment use.'));
      void iT;
    };
    const frm = OS.Dlg.form(o, [['cas', 'Pushover case', 'select', pus], ['func', 'Demand spectrum (RS)', 'select', rs.map(f => f.name)], ['T1', 'T1 (from Modal)', 'num', 's'], ['a', 'Site class factor a', 'num'], ['Cm', 'Cm', 'num'], ['C0', 'C0 (0 = table)', 'num']], () => run());
    OS.Dlg.open('Performance Point — ASCE 41-17 (coefficient method)', h('div', {}, frm, cv, out), null, '820px');
    setTimeout(run, 30);
  };
})(typeof window !== 'undefined' ? window : globalThis);
