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
    base.msg = Object.values(ida.records).reduce((a, r) => a + r.pts.length, 0) + ' analisis (' + parts.length + ' processes)'; base.ok = parts.every(p => p.ok);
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
      const tb = h('table', { class: 't' }); [['Sa(T1) from ' + f.name, res.Sa.toFixed(3) + ' g'], ['Te', res.Te.toFixed(3) + ' s'], ['Vy / W', (b.Vy / W).toFixed(4)], ['Ke', b.Ke.toFixed(0) + ' kN/m'], ['μ_strength', res.mu.toFixed(2)], ['C0 · C1 · C2', `${res.C0.toFixed(2)} · ${res.C1.toFixed(3)} · ${res.C2.toFixed(3)}`], ['δt target', (res.dt * 1000).toFixed(1) + ' mm  (drift atap ' + (res.dt / (R.building.H || 1) * 100).toFixed(2) + '%)']].forEach(([k, v]) => tb.append(h('tr', {}, h('td', {}, k), h('td', {}, v))));
      out.append(tb, over ? h('div', { class: 'note' }, '⚠ The target lies beyond the end of the pushover curve: increase the pushover target displacement.') : '',
        !over && r.snaps ? btn('Show the structure (hinges) at the performance point', () => { const xs = r.snaps.map(s => Math.abs(s.x)); let k = xs.findIndex(x => x >= res.dt); if (k < 0) k = xs.length - 1; OS.Dlg.close(); P.setCase(o.cas); P.st.step = k; P.st.hinges = true; P.refresh(); P.syncStepBar(); }, 'pri') : '',
        h('div', { class: 'small muted' }, 'ASCE 41-17 §7.4.3.3.2 coefficient method: δt = C0·C1·C2·Sa·Te²/(4π²)·g. The curve is idealized bilinear (Ke = secant at 0.6Vy, equal area). C0 from the table (shear building, triangular pattern) when 0; a = 130/60/30 for site classes A–B / C / D–F; Cm from Table 7-4. Te ≈ T1 (initial stiffness taken as effective). Check against the standard before assessment use.'));
      void iT;
    };
    const frm = OS.Dlg.form(o, [['cas', 'Case pushover', 'select', pus], ['func', 'Spektrum demand (RS)', 'select', rs.map(f => f.name)], ['T1', 'T1 (from Modal)', 'num', 's'], ['a', 'Site class factor a', 'num'], ['Cm', 'Cm', 'num'], ['C0', 'C0 (0 = table)', 'num']], () => run());
    OS.Dlg.open('Performance Point — ASCE 41-17 (coefficient method)', h('div', {}, frm, cv, out), null, '820px');
    setTimeout(run, 30);
  };
})(typeof window !== 'undefined' ? window : globalThis);
