/* OpenSees Studio — C1: ground-motion suite tools.
   · response of a linear SDOF (Newmark average acceleration, exact for linear systems, sub-stepped to Δt ≤ T/20)
   · spectral matching in the time domain with the improved tapered-cosine wavelets of Al Atik & Abrahamson (2010),
     Eq. 16: f_j(t) = cos(ω'_j (t − t_j + Δt_j)) · exp(−((t − t_j + Δt_j)/γ_j)²), ω'_j = ω_j√(1−β²), Δt_j = atan(√(1−β²)/β)/ω'_j,
     γ_j = 1.178 f_j^−0.93 (the wavelet integrates to ~zero velocity and displacement, so the matched record keeps its baseline).
     Each iteration: peak response R_i (signed) of every matching period at its time t_i, misfit δR_i = (Q_i − |R_i|)·sgn R_i
     (Q_i = target pseudo-acceleration / ω_i²), C_ij = response of oscillator i at t_i to wavelet j centred at t_j, solve C·b = δR,
     a(t) += g·Σ b_j f_j(t) (g = gain). Keeps the best iterate (smallest max misfit).
   · spectral matching in the frequency domain: Fourier amplitudes scaled by the target / record spectral ratio (phase kept), iterated
   · amplitude scaling of a suite: per-record factor (record mean over the period range = target mean), then one common factor so
     the suite mean is ≥ k × target at every period of the range (k = 1.0 scaled, 1.1 matched — ASCE 7-16 §16.2.3.2 / §16.2.3.3)
   · velocity / displacement by trapezoidal integration, optional polynomial baseline correction.
   Units: accelerations in g in and out (convert before), periods s, Δt s. */
(function (G) {
  const OS = G.OS;
  const GM = OS.GM = {};
  const g0 = 9.80665;

  // displacement history (per unit of ag × 1, i.e. in g·s²) of a linear SDOF to the ground acceleration ag (sampled at dt).
  // i0..i1: integrate only over these samples (response before i0 is zero). Returns Float64Array of length ag.length (zeros outside).
  GM.sdof = (ag, dt, T, zeta = 0.05, i0 = 0, i1 = ag.length - 1) => {
    const n = ag.length, out = new Float64Array(n), w = 2 * Math.PI / T, k = w * w, c = 2 * zeta * w;
    const sub = Math.max(1, Math.ceil(dt / (T / 20))), h = dt / sub, kh = k + 2 * c / h + 4 / (h * h);
    let u = 0, v = 0, a = -(ag[i0] || 0);
    for (let i = i0 + 1; i <= i1; i++) {
      for (let s = 1; s <= sub; s++) {
        const p = -(ag[i - 1] + (ag[i] - ag[i - 1]) * s / sub);
        const ph = p + (4 / (h * h) * u + 4 / h * v + a) + c * (2 / h * u + v);
        const un = ph / kh, vn = 2 / h * (un - u) - v, an = 4 / (h * h) * (un - u) - 4 / h * v - a; u = un; v = vn; a = an;
      }
      out[i] = u;
    }
    return out;
  };
  // peak of |u|: index and signed value
  GM.peak = (u) => { let im = 0, m = 0; for (let i = 0; i < u.length; i++) if (Math.abs(u[i]) > m) { m = Math.abs(u[i]); im = i; } return { i: im, u: u[im] }; };
  // pseudo-acceleration spectrum (g)
  GM.spectrumFast = (ag, dt, Ts, zeta = 0.05) => Ts.map(T => { const w = 2 * Math.PI / T; return w * w * Math.abs(GM.peak(GM.sdof(ag, dt, T, zeta)).u); });
  GM.spectrum = GM.spectrumFast;
  GM.logspace = (a, b, n) => Array.from({ length: n }, (_, k) => +(a * Math.pow(b / a, n > 1 ? k / (n - 1) : 0)).toPrecision(5));
  GM.lerp = (X, Y, x) => { if (x <= X[0]) return Y[0]; for (let i = 1; i < X.length; i++) if (x <= X[i]) return Y[i - 1] + (Y[i] - Y[i - 1]) * (x - X[i - 1]) / (X[i] - X[i - 1]); return Y[Y.length - 1]; };

  // Al Atik & Abrahamson (2010) improved tapered cosine wavelet (Eq. 16), centred so its peak response falls at tj
  GM.wavelet = (n, dt, T, tj, zeta = 0.05) => {
    const f = 1 / T, w = 2 * Math.PI * f, r = Math.sqrt(1 - zeta * zeta), wp = w * r, Dt = Math.atan(r / zeta) / wp, gam = 1.178 * Math.pow(f, -0.93);
    const out = new Float64Array(n), half = 4 * gam, ia = Math.max(0, Math.floor((tj - Dt - half) / dt)), ib = Math.min(n - 1, Math.ceil((tj - Dt + half) / dt));
    for (let i = ia; i <= ib; i++) { const x = i * dt - tj + Dt; out[i] = Math.cos(wp * x) * Math.exp(-(x / gam) * (x / gam)); }
    out.ia = ia; out.ib = ib; return out;
  };

  // dense linear solve with partial pivoting (and a small Tikhonov term to keep near-singular systems stable)
  GM.solve = (A, b, reg = 1e-6) => {
    const n = b.length, M = A.map((r, i) => r.slice()), x = b.slice(); let dmax = 0; for (let i = 0; i < n; i++) dmax = Math.max(dmax, Math.abs(M[i][i]));
    for (let i = 0; i < n; i++) M[i][i] += reg * (dmax || 1) * Math.sign(M[i][i] || 1);
    for (let k = 0; k < n; k++) {
      let p = k; for (let i = k + 1; i < n; i++) if (Math.abs(M[i][k]) > Math.abs(M[p][k])) p = i;
      if (p !== k) { [M[p], M[k]] = [M[k], M[p]]; [x[p], x[k]] = [x[k], x[p]]; }
      const d = M[k][k]; if (Math.abs(d) < 1e-300) continue;
      for (let i = k + 1; i < n; i++) { const f = M[i][k] / d; if (!f) continue; for (let j = k; j < n; j++) M[i][j] -= f * M[k][j]; x[i] -= f * x[k]; }
    }
    for (let k = n - 1; k >= 0; k--) { let s = x[k]; for (let j = k + 1; j < n; j++) s -= M[k][j] * x[j]; x[k] = Math.abs(M[k][k]) > 1e-300 ? s / M[k][k] : 0; }
    return x;
  };

  // misfit statistics of a spectrum against the target over periods Ts: ratio = record / target
  GM.misfit = (Sa, St) => { const r = Sa.map((s, i) => s / St[i]); return { r, max: Math.max(...r), min: Math.min(...r), mean: r.reduce((a, b) => a + b, 0) / r.length, err: Math.max(...r.map(x => Math.abs(x - 1))) }; };

  // time-domain wavelet matching. target: {T:[], Sa:[]} (g). opt: {Tmin, Tmax, n, zeta, tol, maxIter, gain}
  GM.matchWavelet = (ag0, dt, target, opt = {}) => {
    const zeta = opt.zeta ?? 0.05, tol = opt.tol ?? 0.05, maxIter = opt.maxIter ?? 25, gain = opt.gain ?? 1;
    const Ts = opt.periods || GM.logspace(opt.Tmin ?? 0.05, opt.Tmax ?? 4, opt.n ?? 40), N = Ts.length, n = ag0.length;
    const St = Ts.map(T => GM.lerp(target.T, target.Sa, T)), Q = Ts.map((T, i) => St[i] / Math.pow(2 * Math.PI / T, 2));
    // pre-scale so the record spectrum mean equals the target mean over the matching periods (the wavelet step is a linearisation)
    const S0 = GM.spectrumFast(ag0, dt, Ts, zeta), pre = opt.prescale === false ? 1 : St.reduce((a, b) => a + b, 0) / S0.reduce((a, b) => a + b, 0);
    let ag = Float64Array.from(ag0, x => x * pre), best = null, g = gain, last = null; const hist = [];
    for (let it = 0; it <= maxIter; it++) {
      const pk = Ts.map(T => GM.peak(GM.sdof(ag, dt, T, zeta))), Sa = pk.map((p, i) => Math.abs(p.u) * Math.pow(2 * Math.PI / Ts[i], 2)), mf = GM.misfit(Sa, St);
      hist.push(mf.err);
      if (!best || mf.err < best.err) best = { ag: Float64Array.from(ag), err: mf.err, it, Sa, mf };
      if (mf.err <= tol || it === maxIter) break;
      // a step that made the fit worse: go back to the best iterate with half the gain
      if (last != null && mf.err > last * 1.02) { g *= 0.5; ag = Float64Array.from(best.ag); last = best.err; if (g < 0.02) break; continue; }
      if (last != null) g = Math.min(gain, g * 1.5); last = mf.err;
      const dR = pk.map((p, i) => (Q[i] - Math.abs(p.u)) * Math.sign(p.u || 1));
      const W = Ts.map((T, j) => GM.wavelet(n, dt, T, pk[j].i * dt, zeta));
      // C_ij: response of oscillator i at its peak time to wavelet j (integrate from the wavelet start to t_i only)
      const C = Ts.map((T, i) => Ts.map((_, j) => { const w = W[j], ti = pk[i].i; if (w.ia >= ti) return 0; return GM.sdof(w, dt, T, zeta, w.ia, ti)[ti]; }));
      const b = GM.solve(C, dR, opt.reg ?? 1e-6);
      const nag = Float64Array.from(ag); W.forEach((w, j) => { const bj = g * b[j]; if (!isFinite(bj)) return; for (let i = w.ia; i <= w.ib; i++) nag[i] += bj * w[i]; });
      if (!nag.every(isFinite)) break; ag = nag;
    }
    return { ag: Array.from(best.ag), periods: Ts, target: St, Sa: best.Sa, misfit: best.mf, iterations: best.it, history: hist, prescale: pre, method: 'wavelet' };
  };

  // radix-2 FFT in place (re, im arrays, length power of 2); inv → inverse (scaled 1/n)
  GM.fft = (re, im, inv) => {
    const n = re.length; for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
    for (let len = 2; len <= n; len <<= 1) { const ang = 2 * Math.PI / len * (inv ? 1 : -1), wr = Math.cos(ang), wi = Math.sin(ang);
      for (let i = 0; i < n; i += len) { let cr = 1, ci = 0; for (let j = 0; j < len / 2; j++) { const a = i + j, b = a + len / 2, tr = re[b] * cr - im[b] * ci, ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti; const nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr; } } }
    if (inv) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
  };

  // frequency-domain matching: scale Fourier amplitudes by the spectral ratio (interpolated on log f), keep the phase; iterate
  GM.matchFreq = (ag0, dt, target, opt = {}) => {
    const zeta = opt.zeta ?? 0.05, tol = opt.tol ?? 0.05, maxIter = opt.maxIter ?? 20;
    const Ts = opt.periods || GM.logspace(opt.Tmin ?? 0.05, opt.Tmax ?? 4, opt.n ?? 40), St = Ts.map(T => GM.lerp(target.T, target.Sa, T));
    const n0 = ag0.length; let n = 1; while (n < 2 * n0) n <<= 1;
    const fs = Ts.map(T => 1 / T).reverse(); let ag = Array.from(ag0), best = null; const hist = [];
    for (let it = 0; it <= maxIter; it++) {
      const Sa = GM.spectrumFast(ag, dt, Ts, zeta), mf = GM.misfit(Sa, St); hist.push(mf.err);
      if (!best || mf.err < best.err) best = { ag: ag.slice(), err: mf.err, it, Sa, mf };
      if (mf.err <= tol || it === maxIter) break;
      const rat = mf.r.map(x => 1 / Math.max(x, 1e-6)).reverse(), re = new Float64Array(n), im = new Float64Array(n); for (let i = 0; i < n0; i++) re[i] = ag[i];
      GM.fft(re, im, false);
      for (let k = 0; k <= n / 2; k++) { const f = k / (n * dt); let s;
        if (f < fs[0] || f > fs[fs.length - 1]) s = 1; else { const lf = Math.log(f); s = GM.lerp(fs.map(Math.log), rat, lf); }
        re[k] *= s; im[k] *= s; if (k > 0 && k < n / 2) { re[n - k] = re[k]; im[n - k] = -im[k]; } }
      GM.fft(re, im, true); ag = Array.from(re.subarray(0, n0));
    }
    return { ag: best.ag, periods: Ts, target: St, Sa: best.Sa, misfit: best.mf, iterations: best.it, history: hist, method: 'frequency' };
  };

  // velocity (m/s) and displacement (m) of a record in g, trapezoidal; baseline: optional polynomial order (fit on displacement, its
  // second derivative removed from the acceleration) — returns {v, d, PGA, PGV, PGD, vEnd, dEnd}
  GM.integrate = (ag, dt) => { const n = ag.length, v = new Float64Array(n), d = new Float64Array(n);
    for (let i = 1; i < n; i++) { v[i] = v[i - 1] + (ag[i - 1] + ag[i]) * g0 * dt / 2; d[i] = d[i - 1] + (v[i - 1] + v[i]) * dt / 2; }
    const mx = a => a.reduce((m, x) => Math.max(m, Math.abs(x)), 0);
    return { v: Array.from(v), d: Array.from(d), PGA: mx(ag), PGV: mx(v), PGD: mx(d), vEnd: v[n - 1], dEnd: d[n - 1] }; };
  GM.baseline = (ag, dt, order = 3) => {
    const n = ag.length, d = GM.integrate(ag, dt).d, Tn = (n - 1) * dt, m = order + 1;
    // least squares d(t) ≈ Σ c_k (t/Tn)^k, k = 2..order+1 (no constant / linear term: zero initial displacement and velocity)
    const ks = Array.from({ length: order }, (_, i) => i + 2), A = ks.map(() => new Array(order).fill(0)), b = new Array(order).fill(0);
    for (let i = 0; i < n; i++) { const x = i * dt / Tn, p = ks.map(k => Math.pow(x, k)); for (let r = 0; r < order; r++) { b[r] += p[r] * d[i]; for (let c = 0; c < order; c++) A[r][c] += p[r] * p[c]; } }
    const c = GM.solve(A, b, 1e-12);
    return ag.map((a, i) => { const x = i * dt / Tn; let dd = 0; ks.forEach((k, r) => { dd += c[r] * k * (k - 1) * Math.pow(x, k - 2) / (Tn * Tn); }); return a - dd / g0; });
  };

  // suite amplitude scaling. recs: [{ag, dt}] (g). Returns per-record factors (pre-factor × common factor) and the suite mean.
  GM.scaleSuite = (recs, target, o = {}) => {
    const T1 = o.T1 || 1, lo = (o.lo ?? 0.2) * T1, hi = (o.hi ?? 1.5) * T1, k = o.k ?? 1.0, zeta = o.zeta ?? 0.05;
    const Ts = GM.logspace(Math.max(0.01, lo), hi, o.n ?? 30), St = Ts.map(T => GM.lerp(target.T, target.Sa, T));
    const sp = recs.map(r => GM.spectrumFast(r.ag, r.dt, Ts, zeta));
    const pre = sp.map(S => o.individual === false ? 1 : St.reduce((a, b) => a + b, 0) / S.reduce((a, b) => a + b, 0));
    const mean = Ts.map((_, i) => sp.reduce((a, S, r) => a + S[i] * pre[r], 0) / sp.length);
    const common = Math.max(...mean.map((m, i) => k * St[i] / m));
    return { periods: Ts, target: St, factors: pre.map(p => p * common), pre, common, mean: mean.map(m => m * common), spectra: sp.map((S, r) => S.map(x => x * pre[r] * common)), k, lo, hi };
  };

  // full matching pipeline used by the dialog. method: 'wavelet+frequency' (default) | 'wavelet' | 'frequency'.
  // Periods below 10·Δt are not matched (a wavelet needs ≥ 10 samples per cycle). Returns the record in g with a dense check
  // (150 periods over the matching range) and the integrated velocity / displacement.
  GM.match = (ag, dt, target, o = {}) => {
    const method = o.method || 'wavelet+frequency', Tmin = Math.max(o.Tmin ?? 0.1, 10 * dt), Tmax = Math.max(o.Tmax ?? 4, Tmin * 2), zeta = o.zeta ?? 0.05, tol = o.tol ?? 0.05;
    let r = null, a = ag, its = 0;
    if (method !== 'frequency') { r = GM.matchWavelet(a, dt, target, { Tmin, Tmax, n: o.n ?? 40, zeta, tol, maxIter: o.maxIter ?? 40, reg: o.reg ?? 0.01 }); a = r.ag; its += r.iterations; }
    if (method !== 'wavelet') { const pre = method === 'frequency' ? (() => { const Ts = GM.logspace(Tmin, Tmax, 30), S = GM.spectrumFast(a, dt, Ts, zeta), St = Ts.map(T => GM.lerp(target.T, target.Sa, T)); return St.reduce((x, y) => x + y, 0) / S.reduce((x, y) => x + y, 0); })() : 1;
      const f = GM.matchFreq(a.map(x => x * pre), dt, target, { Tmin, Tmax, n: o.nf ?? 100, zeta, tol: Math.min(tol, 0.03), maxIter: o.maxIterF ?? 15 }); a = f.ag; its += f.iterations; }
    if (o.baseline !== false) a = GM.baseline(a, dt, o.order ?? 3);
    const Tc = GM.logspace(Tmin, Tmax, 150), Sc = GM.spectrumFast(a, dt, Tc, zeta), St = Tc.map(T => GM.lerp(target.T, target.Sa, T)), mf = GM.misfit(Sc, St);
    return { ag: a.map(x => +x.toPrecision(7)), Tmin, Tmax, method, iterations: its, check: { T: Tc, Sa: Sc, target: St, min: mf.min, max: mf.max, mean: mf.mean }, motion: GM.integrate(a, dt) };
  };

  // ---------- dialog: Define › Functions › Ground Motion Suite (scaling & spectral matching) ----------
  GM.dialog = () => {
    const h = OS.h, D = OS.Dlg, M = () => OS.App.M, btn = (t, fn, cls) => h('button', { class: 'btn ' + (cls || ''), onclick: fn }, t);
    const fns = M().functions || [], ths = fns.filter(f => f.type === 'TH' && (f.values || []).length > 4), rss = fns.filter(f => f.type === 'RS');
    if (!ths.length) return OS.say('Define at least one time-history function first (Define › Functions › Import records).');
    if (!rss.length) return OS.say('Define a response-spectrum function as the target first (Define › Functions, "Generate SNI 1726:2019 spectrum").');
    const st = GM._st = Object.assign({ target: rss[0].name, method: 'Spectral matching: wavelets + frequency refinement', T1: 1.0, lo: 0.2, hi: 1.5, Tmin: 0.1, Tmax: 4, n: 40, tol: 5, level: 110, maxIter: 40, zeta: 0.05, baseline: true, suffix: '-SM', pick: {} }, GM._st || {});
    ths.forEach(f => { if (st.pick[f.name] == null) st.pick[f.name] = true; });
    const METH = { 'Spectral matching: wavelets + frequency refinement': 'wavelet+frequency', 'Spectral matching: wavelets (time domain)': 'wavelet', 'Spectral matching: frequency domain': 'frequency', 'Amplitude scaling of the suite': 'scale' };
    const toG = f => (f.values || []).map(v => v * (OS.GM_UNITS ? (OS.GM_UNITS[f.units] ?? 1) : (f.units === 'g' ? 1 : 1 / g0)));
    const fromG = (f, a) => { const k = OS.GM_UNITS ? (OS.GM_UNITS[f.units] ?? 1) : (f.units === 'g' ? 1 : 1 / g0); return a.map(v => +(v / k).toPrecision(7)); };
    const tgt = () => { const f = rss.find(x => x.name === st.target) || rss[0]; if (!f.T) { const s = OS.sniSpectrum(f.SDS || 0.8, f.SD1 || 0.5, f.TL || 6); f.T = s.T; f.Sa = s.Sa; } return { T: f.T, Sa: f.Sa }; };
    let res = null, cur = 0;
    const list = h('div', { style: { maxHeight: '150px', overflow: 'auto', border: '1px solid var(--line)', padding: '4px' } });
    const drawList = () => { list.innerHTML = ''; ths.forEach(f => list.append(h('label', { style: { display: 'block' } }, h('input', { type: 'checkbox', checked: !!st.pick[f.name], onchange: e => { st.pick[f.name] = e.target.checked; } }), ` ${f.name} · Δt ${f.dt} s · ${(f.values.length * f.dt).toFixed(1)} s · ${f.units}`))); };
    drawList();
    const isScale = () => METH[st.method] === 'scale';
    const frm = D.form(st, [['target', 'Target spectrum', 'select', rss.map(f => f.name)], ['method', 'Method', 'select', Object.keys(METH)],
      ['_h1', 'Code check range', 'hdr'], ['T1', 'Fundamental period T', 'num', 's'], ['lo', 'Lower limit (×T)', 'num'], ['hi', 'Upper limit (×T)', 'num'],
      ['_h2', 'Matching', 'hdr', null, o => !isScale()], ['Tmin', 'Shortest matched period', 'num', 's', o => !isScale()], ['Tmax', 'Longest matched period', 'num', 's', o => !isScale()], ['n', 'Number of wavelet periods', 'num', '', o => !isScale()],
      ['level', 'Match to (% of the target)', 'num', '%', o => !isScale()], ['tol', 'Tolerance', 'num', '%', o => !isScale()], ['maxIter', 'Max iterations', 'num', '', o => !isScale()], ['zeta', 'Damping ζ', 'num'], ['baseline', 'Baseline correction (cubic)', 'check', null, o => !isScale()], ['suffix', 'Name suffix of the new functions', 'textE']], () => { if (st.method) st.suffix = isScale() ? (st.suffix === '-SM' ? '-SC' : st.suffix) : (st.suffix === '-SC' ? '-SM' : st.suffix); });
    const info = h('div', { class: 'small', style: { margin: '6px 0' } }, 'Choose the records and press Run.');
    const cvS = h('canvas', { class: 'prev', style: { height: '300px', width: '100%' } }), cvA = h('canvas', { class: 'prev', style: { height: '190px', width: '100%' } }), cvV = h('canvas', { class: 'prev', style: { height: '190px', width: '100%' } });
    const recSel = h('select', { onchange: e => { cur = +e.target.value; drawRec(); } }), tbl = h('div', { style: { overflow: 'auto', maxHeight: '220px' } });
    const drawSpec = () => {
      if (!res) return; const t = tgt(), T1 = st.T1, lo = st.lo * T1, hi = st.hi * T1, Ts = res.Ts, k = res.k;
      const ser = [{ x: t.T.filter(x => x > 0 && x <= Ts[Ts.length - 1]), y: t.Sa.filter((_, i) => t.T[i] > 0 && t.T[i] <= Ts[Ts.length - 1]), name: 'Target ' + st.target, color: '#c92a2a', dash: [6, 3], w: 2 }];
      ser.push({ x: Ts, y: Ts.map(T => k * GM.lerp(t.T, t.Sa, T)), name: `${Math.round(k * 100)} % target (suite mean limit)`, color: '#e8590c', dash: [2, 3], w: 1.2 });
      res.recs.forEach((r, i) => ser.push({ x: Ts, y: r.after, name: i < 6 ? r.name : '', color: i === cur ? '#1663c7' : 'rgba(22,99,199,0.30)', w: i === cur ? 1.8 : 1 }));
      ser.push({ x: Ts, y: res.recs[cur].before, name: res.recs[cur].name + ' before', color: '#868e96', w: 1.2, dash: [4, 2] });
      ser.push({ x: Ts, y: res.mean, name: 'Suite mean', color: '#2b8a3e', w: 2.6 });
      ser.push({ x: [lo, lo], y: [0, Math.max(...t.Sa)], name: '', color: '#adb5bd', dash: [1, 3], w: 1 }, { x: [hi, hi], y: [0, Math.max(...t.Sa)], name: '', color: '#adb5bd', dash: [1, 3], w: 1 });
      OS.Plot(cvS, ser, { xl: 'Period T (s)', yl: `Sa (g), ζ = ${st.zeta}` });
    };
    const drawRec = () => {
      if (!res) return; const r = res.recs[cur], tt = r.after_ag.map((_, i) => i * r.dt), t0 = r.before_ag.map((_, i) => i * r.dt);
      OS.Plot(cvA, [{ x: t0, y: r.before_ag, name: 'before', color: '#adb5bd', w: 1 }, { x: tt, y: r.after_ag, name: 'after', color: '#1663c7', w: 1 }], { xl: 'time (s)', yl: 'a (g)' });
      OS.Plot(cvV, [{ x: tt, y: r.motion.v, name: 'velocity (m/s)', color: '#2b8a3e', w: 1.2 }, { x: tt, y: r.motion.d, name: 'displacement (m)', color: '#7048e8', w: 1.2 }], { xl: 'time (s)', yl: 'after: v (m/s), d (m)' });
      drawSpec();
    };
    const drawTable = () => {
      if (!res) return; const f3 = v => (+v).toFixed(3);
      const head = ['Record', 'Δt (s)', 'PGA before (g)', 'PGA after (g)', 'Factor / iterations', 'PGV after (m/s)', 'PGD after (m)', 'v end (m/s)', 'd end (m)', 'min ratio', 'max ratio', 'mean ratio'];
      const rows = res.recs.map(r => [r.name, r.dt, f3(r.pga0), f3(r.motion.PGA), r.factor != null ? '× ' + f3(r.factor) : r.iterations + ' it.', f3(r.motion.PGV), f3(r.motion.PGD), f3(r.motion.vEnd), f3(r.motion.dEnd), f3(r.rmin), f3(r.rmax), f3(r.rmean)]);
      tbl.innerHTML = ''; const t = h('table', { class: 't' }, h('tr', {}, ...head.map(x => h('th', {}, x)))); rows.forEach(r => t.append(h('tr', {}, ...r.map(v => h('td', {}, String(v)))))); tbl.append(t);
      const ok = res.suiteMin >= res.k - 1e-6;
      info.innerHTML = ''; info.append(h('b', { style: { color: ok ? '#2b8a3e' : '#c92a2a' } }, `Suite mean / target over ${(st.lo * st.T1).toFixed(2)}–${(st.hi * st.T1).toFixed(2)} s: min ${f3(res.suiteMin)} (needs ≥ ${res.k.toFixed(2)}) → ${ok ? 'OK' : 'NOT OK'}`),
        h('div', { class: 'muted' }, `Ratios per record over the same range. ${res.note}`));
    };
    const run = async () => {
      const picked = ths.filter(f => st.pick[f.name]); if (!picked.length) return OS.say('Choose at least one record.');
      const t = tgt(), meth = METH[st.method], T1 = st.T1, lo = st.lo * T1, hi = st.hi * T1, out = [];
      info.textContent = 'Running…';
      if (meth === 'scale') {
        const sc = GM.scaleSuite(picked.map(f => ({ ag: toG(f), dt: f.dt })), t, { T1, lo: st.lo, hi: st.hi, k: 1.0, zeta: st.zeta });
        picked.forEach((f, i) => { const a0 = toG(f), a = a0.map(x => x * sc.factors[i]); out.push({ name: f.name, fn: f, dt: f.dt, factor: sc.factors[i], before_ag: a0, after_ag: a, motion: GM.integrate(a, f.dt) }); });
      } else {
        for (const f of picked) { info.textContent = `Matching ${f.name} (${out.length + 1}/${picked.length})…`; await new Promise(r => setTimeout(r, 20));
          const a0 = toG(f), m = GM.match(a0, f.dt, { T: t.T, Sa: t.Sa.map(x => x * (st.level || 100) / 100) }, { method: meth, Tmin: st.Tmin, Tmax: st.Tmax, n: Math.round(st.n), tol: st.tol / 100, maxIter: Math.round(st.maxIter), zeta: st.zeta, baseline: st.baseline });
          out.push({ name: f.name, fn: f, dt: f.dt, iterations: m.iterations, before_ag: a0, after_ag: m.ag, motion: m.motion, Tmin: m.Tmin, Tmax: m.Tmax }); }
      }
      const Tmax = Math.max(hi * 1.3, meth === 'scale' ? 0 : st.Tmax, 3), Ts = GM.logspace(Math.max(0.02, out.reduce((a, r) => Math.min(a, 2 * r.dt), 0.05)), Tmax, 90);
      for (const r of out) { await new Promise(rr => setTimeout(rr, 5)); r.pga0 = r.before_ag.reduce((m, x) => Math.max(m, Math.abs(x)), 0); r.before = GM.spectrumFast(r.before_ag, r.dt, Ts, st.zeta); r.after = GM.spectrumFast(r.after_ag, r.dt, Ts, st.zeta);
        const idx = Ts.map((T, i) => i).filter(i => Ts[i] >= lo && Ts[i] <= hi), rat = idx.map(i => r.after[i] / GM.lerp(t.T, t.Sa, Ts[i])); r.rmin = Math.min(...rat); r.rmax = Math.max(...rat); r.rmean = rat.reduce((a, b) => a + b, 0) / rat.length; }
      const mean = Ts.map((_, i) => out.reduce((a, r) => a + r.after[i], 0) / out.length), idx = Ts.map((T, i) => i).filter(i => Ts[i] >= lo && Ts[i] <= hi);
      const k = meth === 'scale' ? 1.0 : 1.1;
      res = { recs: out, Ts, mean, k, suiteMin: Math.min(...idx.map(i => mean[i] / GM.lerp(t.T, t.Sa, Ts[i]))),
        note: meth === 'scale' ? 'Amplitude scaling: each record first brought to the target mean over the range, then one common factor so the suite mean is ≥ 100 % of the target at every period of the range (ASCE 7-16 §16.2.3.2; SNI 1726:2019 follows the same scaling idea, check the clause in force).'
          : `Spectral matching (${meth}): wavelets of Al Atik & Abrahamson (2010), frequency-domain refinement keeps the phase; periods ${out[0].Tmin.toFixed(2)}–${out[0].Tmax.toFixed(2)} s (≥ 10Δt), matched to ${st.level} % of the target. Baseline: cubic polynomial on the displacement; check the end drift. ASCE 7-16 §16.2.3.3 asks the suite mean of matched records to be ≥ 110 % of the target over the range: apply a common factor (button below) when it is lower.` };
      recSel.innerHTML = ''; out.forEach((r, i) => recSel.append(h('option', { value: i }, r.name))); cur = 0; drawTable(); drawRec();
    };
    const bump = () => { if (!res || res.suiteMin >= res.k) return; const f = res.k / res.suiteMin; res.recs.forEach(r => { r.after_ag = r.after_ag.map(x => +(x * f).toPrecision(7)); r.after = r.after.map(x => x * f); r.motion = GM.integrate(r.after_ag, r.dt); r.rmin *= f; r.rmax *= f; r.rmean *= f; if (r.factor != null) r.factor *= f; });
      res.mean = res.mean.map(x => x * f); res.suiteMin *= f; res.note += ` Common factor × ${f.toFixed(3)} applied.`; drawTable(); drawRec(); };
    const save = () => {
      if (!res) return OS.say('Run first.'); const names = [];
      res.recs.forEach(r => { const f = r.fn, nm = (st.suffix ? f.name + st.suffix : f.name); let o = fns.find(x => x.name === nm);
        if (!o) { o = Object.assign(JSON.parse(JSON.stringify(f)), { name: nm }); delete o._sc; fns.push(o); }
        o.values = fromG(f, r.after_ag); o.dt = r.dt; o.scaleNote = (r.factor != null ? `×${r.factor.toFixed(3)} suite scaling to ${st.target}` : `spectrally matched to ${st.target} (${st.method.replace('Spectral matching: ', '')}, ${(r.Tmin || 0).toFixed(2)}–${(r.Tmax || 0).toFixed(2)} s)`) + ` · ${st.lo}–${st.hi}T, T=${st.T1} s`; names.push(nm); });
      D.close(); OS.App.toast(`Saved ${names.length} function(s): ${names.join(', ')}`, 4000);
    };
    const exportX = () => { if (!res) return OS.say('Run first.');
      const nmax = Math.max(...res.recs.map(r => r.after_ag.length)), acc = [['time (s) — per record Δt'].concat(res.recs.map(r => `${r.name} (g), Δt ${r.dt}`))];
      for (let i = 0; i < nmax; i++) acc.push([i].concat(res.recs.map(r => r.after_ag[i] ?? '')));
      const sp = [['T (s)', 'target (g)', 'suite mean (g)'].concat(res.recs.flatMap(r => [r.name + ' before', r.name + ' after']))].concat(res.Ts.map((T, i) => [T, GM.lerp(tgt().T, tgt().Sa, T), res.mean[i]].concat(res.recs.flatMap(r => [r.before[i], r.after[i]]))));
      acc[0][0] = 'sample'; OS.XLSX.save('ground_motion_suite', [{ name: 'Accelerations', rows: acc }, { name: 'Spectra', rows: sp }]); };
    const body = h('div', { style: { display: 'grid', gridTemplateColumns: 'minmax(300px,1fr) 2.2fr', gap: '12px' } },
      h('div', {}, h('h4', {}, 'Records'), list, frm, h('div', { class: 'btns', style: { marginTop: '6px' } }, btn('Run', run, 'pri')), info,
        h('div', { class: 'small muted' }, 'Wavelet matching after Al Atik & Abrahamson (2010), "An improved method for nonstationary spectral matching", Earthquake Spectra 26(3). The time-domain adjustment keeps the non-stationary character of the record; check the velocity and displacement traces after matching.')),
      h('div', {}, cvS, h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center', margin: '4px 0' } }, h('b', {}, 'Record'), recSel), cvA, cvV, tbl));
    D.open('Ground Motion Suite — scaling & spectral matching', body, [btn('Apply common factor to reach the suite limit', bump), btn('Export → Excel', exportX), btn('Cancel', () => D.cancel()), btn('Save as functions', save, 'pri')], 'min(1400px,98vw)');
  };
})(window);
