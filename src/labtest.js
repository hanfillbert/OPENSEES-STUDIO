/* OpenSees Studio — laboratory test validation (roadmap V1–V2).
   V1: displacement-controlled cyclic loading protocols for the Pushover case:
       ACI 374.1-05 (three fully reversed cycles per drift ratio, each drift ratio 1.25–1.5 × the previous, up to ≥ 0.035),
       FEMA 461 Protocol I (two cycles per step, a(i+1) = 1.4·a(i), Δ0 ≈ 0.0015 drift when no damage data, ≥ 10 steps to Δm),
       a user table (amplitude × cycles) or a measured displacement history imported from CSV / Excel.
   V2: experimental force–displacement curve import, overlay with the OpenSees curve and difference metrics
       (peak force each sign, initial stiffness, cumulative energy).
   Units: displacement m (tables may be given in mm or drift ratio), force kN. */
(function (G) {
  const OS = G.OS;
  const L = OS.Lab = {};
  const r6 = x => +(+x).toPrecision(6);

  // amplitude list → path of peaks (+a, −a per cycle), back to 0 at the end
  L.cyc = (levels, first = 1) => { const v = []; levels.forEach(([a, n, sg]) => { const s1 = (sg === -1 || sg === 1 ? sg : first) * Math.abs(a); for (let i = 0; i < Math.max(1, n | 0); i++) v.push(r6(s1), r6(-s1)); }); v.push(0); return v; };
  // ACI 374.1-05: d0 in the linear range, factor 1.25–1.5, three cycles per level, last level ≥ dmax (default 0.035)
  L.aci374 = (d0 = 0.002, f = 1.25, dmax = 0.035, n = 3) => { f = Math.min(1.5, Math.max(1.25, f)); const lv = []; let d = d0; while (d < dmax * (1 - 1e-9) && lv.length < 60) { lv.push([d, n]); d *= f; } lv.push([dmax, n]); return lv; };
  // FEMA 461 Protocol I: a(i+1) = 1.4 a(i), two cycles per step, up to Δm; continued by 0.3 Δm steps when dmax > Δm is asked
  L.fema461 = (d0 = 0.0015, dm = 0.03, n = 2, dmax) => { const lv = []; let a = d0; while (a < dm * (1 - 1e-9) && lv.length < 60) { lv.push([a, n]); a *= 1.4; } lv.push([dm, n]);
    if (dmax > dm) { let b = dm + 0.3 * dm; while (b <= dmax * (1 + 1e-9) && lv.length < 80) { lv.push([b, n]); b += 0.3 * dm; } } return lv; };
  // parse "amplitude cycles" rows or a one/two-column displacement history (separators: space, tab, comma, semicolon)
  L.parse = (txt) => String(txt || '').split(/\r?\n/).map(s => s.trim()).filter(s => s && !/^[#/]/.test(s)).map(s => s.split(/[\s,;\t]+/).filter(Boolean).map(t => /^push$/i.test(t) ? 1 : /^pull$/i.test(t) ? -1 : Number(t))).filter(r => r.length && r.every(isFinite));
  // case → { v: path values, unit: 'drift' | 'mm' | 'm', dense }
  L.path = (c) => {
    const p = c.protocol, fd = c.pfirst === 'pull' ? -1 : 1;
    if (p === 'ACI 374.1') return { v: L.cyc(L.aci374(+c.d0 || 0.002, +c.pfac || 1.25, +c.target > 0 && +c.target < 0.2 ? +c.target : 0.035, 3), fd), unit: 'drift' };
    if (p === 'FEMA 461') return { v: L.cyc(L.fema461(+c.d0 || 0.0015, +c.target > 0 && +c.target < 0.2 ? +c.target : 0.03, 2), fd), unit: 'drift' };
    if (p === 'table') { const u = c.punit || 'drift%'; return { v: L.cyc(L.parse(c.ptable).map(r => [u === 'drift%' ? r[0] / 100 : r[0], r.length > 1 ? r[1] : 1, r[2]]), fd), unit: u === 'drift%' ? 'drift' : u }; }
    if (p === 'history') { const u = c.punit || 'mm', rows = L.parse(c.phist); const v = rows.map(r => (r.length > 1 ? r[1] : r[0]) / (u === 'drift%' ? 100 : 1)); return { v, unit: u === 'drift%' ? 'drift' : u, dense: true }; }
    return null;
  };
  L.PROTOCOLS = ['mono', 'cyclic', 'ACI 374.1', 'FEMA 461', 'table', 'history'];

  // ---------- metrics (V2) ----------
  // d, f arrays in consistent units (m, kN)
  L.metrics = (d, f) => {
    const n = Math.min(d.length, f.length); if (n < 2) return null;
    let fp = 0, fn = 0, dp = 0, dn = 0, E = 0, dmx = 0;
    for (let i = 0; i < n; i++) { if (f[i] > fp) { fp = f[i]; dp = d[i]; } if (f[i] < fn) { fn = f[i]; dn = d[i]; } dmx = Math.max(dmx, Math.abs(d[i])); if (i) E += 0.5 * (f[i] + f[i - 1]) * (d[i] - d[i - 1]); }
    // initial stiffness: secant to the first point reaching 40 % of the peak force of that sign (first excursion)
    let K0 = null; const fr = 0.4 * Math.max(fp, -fn);
    for (let i = 1; i < n; i++) if (Math.abs(f[i]) >= fr && Math.abs(d[i]) > 0) { K0 = Math.abs(f[i] / d[i]); break; }
    return { Fpos: fp, dFpos: dp, Fneg: fn, dFneg: dn, K0, E, dmax: dmx, n };
  };
  // energy of b truncated to the displacement range reached by a (fair comparison when one run stops earlier)
  L.compare = (exp, mod) => {
    const a = L.metrics(exp.d, exp.f), b = L.metrics(mod.d, mod.f); if (!a || !b) return null;
    const pct = (x, y) => (x && isFinite(x) && isFinite(y)) ? 100 * (y - x) / Math.abs(x) : null;
    const rows = [['Peak force + (kN)', a.Fpos, b.Fpos, pct(a.Fpos, b.Fpos)], ['Displacement at peak + (mm)', 1000 * a.dFpos, 1000 * b.dFpos, pct(a.dFpos, b.dFpos)],
      ['Peak force − (kN)', a.Fneg, b.Fneg, pct(a.Fneg, b.Fneg)], ['Displacement at peak − (mm)', 1000 * a.dFneg, 1000 * b.dFneg, pct(a.dFneg, b.dFneg)],
      ['Initial stiffness, secant at 0.4 Fmax (kN/m)', a.K0, b.K0, pct(a.K0, b.K0)], ['Cumulative energy ∫F du (kN·m)', a.E, b.E, pct(a.E, b.E)], ['Max |displacement| (mm)', 1000 * a.dmax, 1000 * b.dmax, pct(a.dmax, b.dmax)]];
    return { a, b, rows };
  };
  // experimental record from text: columns [d, F] or [step, d, F]; unit conversion to m / kN; optional sign flips
  L.readExp = (txt, o = {}) => { const rows = L.parse(txt).filter(r => r.length >= 2), ku = o.dUnit === 'mm' ? 0.001 : o.dUnit === 'drift' ? (+o.h || 1) : 1, kf = o.fUnit === 'N' ? 0.001 : o.fUnit === 'MN' ? 1000 : 1;
    const i0 = rows.length && rows[0].length >= 3 ? 1 : 0; return { d: rows.map(r => r[i0] * ku * (o.flipD ? -1 : 1)), f: rows.map(r => r[i0 + 1] * kf * (o.flipF ? -1 : 1)) }; };

  // ---------- simple canvas chart for the dialogs ----------
  const TA = (attrs, val) => { const t = OS.h('textarea', attrs); t.value = val || ''; return t; };
  L.plot = (cv, series, o = {}) => {
    const g = cv.getContext('2d'), W = cv.width, H = cv.height, pd = { l: 64, r: 14, t: 14, b: 40 }; g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
    const pts = series.flatMap(s => s.x.map((x, i) => [x, s.y[i]])).filter(p => isFinite(p[0]) && isFinite(p[1])); if (!pts.length) return;
    let x0 = Math.min(...pts.map(p => p[0])), x1 = Math.max(...pts.map(p => p[0])), y0 = Math.min(...pts.map(p => p[1])), y1 = Math.max(...pts.map(p => p[1]));
    if (o.sym) { const a = Math.max(Math.abs(y0), Math.abs(y1)) || 1; y0 = -a * 1.08; y1 = a * 1.08; } if (x1 <= x0) x1 = x0 + 1; if (y1 <= y0) y1 = y0 + 1;
    const X = x => pd.l + (x - x0) / (x1 - x0) * (W - pd.l - pd.r), Y = y => H - pd.b - (y - y0) / (y1 - y0) * (H - pd.t - pd.b);
    g.strokeStyle = '#ccd3dc'; g.strokeRect(pd.l, pd.t, W - pd.l - pd.r, H - pd.t - pd.b); g.strokeStyle = '#999'; g.beginPath(); g.moveTo(pd.l, Y(0)); g.lineTo(W - pd.r, Y(0)); if (x0 < 0) { g.moveTo(X(0), pd.t); g.lineTo(X(0), H - pd.b); } g.stroke();
    g.fillStyle = '#333'; g.font = '11px sans-serif'; g.textAlign = 'right'; [y0, 0, y1].forEach(v => g.fillText(+v.toPrecision(3), pd.l - 4, Y(v) + 4)); g.textAlign = 'center'; [x0, x1].forEach(v => g.fillText(+v.toPrecision(3), X(v), H - pd.b + 14));
    g.fillText(o.xl || '', (pd.l + W - pd.r) / 2, H - 6); g.save(); g.translate(14, (pd.t + H - pd.b) / 2); g.rotate(-Math.PI / 2); g.fillText(o.yl || '', 0, 0); g.restore();
    const col = ['#1663c7', '#d9480f', '#2b8a3e']; series.forEach((s, k) => { g.strokeStyle = s.color || col[k % 3]; g.lineWidth = s.w || 1.6; g.beginPath(); s.x.forEach((x, i) => i ? g.lineTo(X(x), Y(s.y[i])) : g.moveTo(X(x), Y(s.y[i]))); g.stroke();
      if (s.name) { g.fillStyle = s.color || col[k % 3]; g.textAlign = 'left'; g.fillRect(pd.l + 10, pd.t + 8 + 16 * k, 14, 3); g.fillStyle = '#222'; g.fillText(s.name, pd.l + 30, pd.t + 13 + 16 * k); } });
  };

  // protocol preview + import, shown under the Pushover case form
  L.caseExtra = (o, redraw) => {
    const h = OS.h, box = h('div');
    if (!o.protocol || o.protocol === 'mono') return box;
    const pth = o.protocol === 'cyclic' ? { v: L.cyc(String(o.amps || '0.25 0.5 0.75 1').split(/[\s,]+/).filter(Boolean).map(a => [+a * (+o.target || 0.02), +o.cycles || 2])), unit: (+o.target || 0.02) < 0.2 ? 'drift' : 'm' } : L.path(o);
    if (o.protocol === 'table') { if (o.ptable == null) o.ptable = '0.25 3\n0.5 3\n0.75 3\n1.0 3\n1.5 3\n2.0 3\n3.0 2\n4.0 2';
      const gen = { a0: 0.25, step: 0.25, mode: '+', n: 8, cyc: 3 }, inp = (k, w) => h('input', { type: 'number', step: 'any', value: gen[k], style: { width: w || '62px' }, onchange: e => { gen[k] = +e.target.value; } });
      const mode = h('select', { onchange: e => { gen.mode = e.target.value; } }, h('option', { value: '+' }, '+ increment'), h('option', { value: '×' }, '× factor'));
      box.append(h('h4', {}, `Protocol table (${o.punit || 'drift%'}): one row per level — amplitude, cycles, optional push / pull for the first half-cycle`), TA({ rows: 7, style: { width: '100%', fontFamily: 'monospace' }, onchange: e => { o.ptable = e.target.value; redraw(); } }, o.ptable),
        h('div', { class: 'btns', style: { alignItems: 'center', flexWrap: 'wrap' } }, h('span', { class: 'small' }, 'Generate: first'), inp('a0'), mode, inp('step'), h('span', { class: 'small' }, 'levels'), inp('n', '48px'), h('span', { class: 'small' }, 'cycles'), inp('cyc', '48px'),
          h('button', { class: 'btn', onclick: () => { const rows = []; let a = gen.a0; for (let i = 0; i < Math.max(1, gen.n | 0); i++) { rows.push(`${+a.toPrecision(6)} ${gen.cyc | 0}`); a = gen.mode === '×' ? a * gen.step : a + gen.step; } o.ptable = rows.join('\n'); redraw(); } }, 'Generate'))); }
    if (o.protocol === 'history') box.append(h('h4', {}, 'Test displacement history: one value per row, or two columns (step / time, displacement); paste from Excel or import'),
      TA({ rows: 6, style: { width: '100%', fontFamily: 'monospace' }, placeholder: '0\n2.5\n-2.5\n5\n-5\n…', onchange: e => { o.phist = e.target.value; redraw(); } }, o.phist),
      h('div', { class: 'btns' }, h('button', { class: 'btn', onclick: () => OS.App.pickFile('.csv,.txt,.dat', txt => { o.phist = txt; redraw(); }) }, 'Import CSV / TXT…')));
    // protocol templates (kept in this computer for reuse in other models)
    if (o.protocol !== 'cyclic') { const KEY = 'oss.protocols', lib = (() => { try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch (e) { return []; } })(), F = ['protocol', 'punit', 'ptable', 'phist', 'd0', 'pfac', 'target', 'pfirst'];
      const sel = h('select', {}, h('option', { value: '' }, lib.length ? '(load a saved protocol)' : '(no saved protocols)'), ...lib.map((t, i) => h('option', { value: i }, t.name)));
      sel.onchange = () => { const t = lib[+sel.value]; if (!t) return; F.forEach(k => { if (t[k] !== undefined) o[k] = t[k]; }); redraw(); };
      const nm = h('input', { type: 'text', placeholder: 'template name, e.g. Lab A — column test', style: { width: '210px' } });
      const fsel = h('select', { onchange: e => { o.pfirst = e.target.value; redraw(); } }, h('option', { value: 'push' }, 'first half-cycle: push (+)'), h('option', { value: 'pull' }, 'first half-cycle: pull (−)')); fsel.value = o.pfirst || 'push';
      box.append(h('div', { class: 'btns', style: { alignItems: 'center', flexWrap: 'wrap' } }, fsel, sel, nm, h('button', { class: 'btn', onclick: () => { const n = nm.value.trim(); if (!n) return OS.App.toast && OS.App.toast('Type a template name', 2000); const t = { name: n }; F.forEach(k => { t[k] = o[k]; }); const i = lib.findIndex(x => x.name === n); if (i >= 0) lib[i] = t; else lib.push(t); try { localStorage.setItem(KEY, JSON.stringify(lib)); } catch (e) { /* storage full */ } OS.App.toast && OS.App.toast('Protocol template saved', 2000); redraw(); } }, 'Save as template'))); }
    if (pth && pth.v && pth.v.length) {
      const cv = h('canvas', { width: 640, height: 220, style: { width: '100%', border: '1px solid #ddd', borderRadius: '4px' } }); box.append(h('h4', {}, `Loading protocol preview — ${pth.v.length} target points, max |u| = ${+Math.max(...pth.v.map(Math.abs)).toPrecision(4)} ${pth.unit === 'drift' ? '(drift ratio × control height)' : pth.unit}`), cv);
      setTimeout(() => L.plot(cv, [{ x: [0, ...pth.v.map((v, i) => i + 1)], y: [0, ...pth.v] }], { xl: 'target point', yl: pth.unit === 'drift' ? 'drift ratio' : pth.unit, sym: true }), 0);
    }
    box.append(h('div', { class: 'okbox' }, 'Displacement control at the control node (top master, or the highest joint). For a laboratory specimen use the load pattern "Control node" (one actuator load at that joint) and apply the axial load in the previous gravity case. Protocol table and history: amplitudes in drift % (of the control-joint height above the base), drift ratio, mm or m. ACI 374.1-05: three fully reversed cycles per drift ratio, each 1.25–1.5 × the previous, up to ≥ 0.035. FEMA 461 Protocol I: two cycles per step, a(i+1) = 1.4·a(i) from Δ0 (≈ 0.0015 drift) to Δm = target. Compare with a test in Results › Compare with experiment.'));
    return box;
  };

  // ---------- V2 dialog: experiment vs OpenSees ----------
  L.dialog = () => {
    const h = OS.h, D = OS.Dlg, App = OS.App, R = App.R, m = App.M;
    const cs = R ? Object.keys(R.cases).filter(k => R.cases[k].curve && R.cases[k].curve.disp && R.cases[k].curve.disp.length > 1) : [];
    m.experiments = m.experiments || [];
    const o = Object.assign({ case: cs[0] || '', name: 'Test 1', dUnit: 'mm', fUnit: 'kN', flipD: false, flipF: false, h: 1, txt: '' }, m.experiments[0] ? { name: m.experiments[0].name, case: m.experiments[0].case || cs[0], mx: m.experiments[0].mx, my: m.experiments[0].my, txt: m.experiments[0].txt || '', dUnit: m.experiments[0].dUnit || 'mm', fUnit: m.experiments[0].fUnit || 'kN', flipD: !!m.experiments[0].flipD, flipF: !!m.experiments[0].flipF, h: m.experiments[0].h || 1 } : {});
    const cv = h('canvas', { width: 900, height: 420, style: { width: '100%', border: '1px solid #ddd', borderRadius: '4px' } }), res = h('div');
    const src = (c, k, isX) => { if (!c) return null; if (k && k.startsWith('mon:') && c.mon && c.mon.series) { const v = c.mon.series[k.slice(4)]; return v ? v.slice(1) : null; } return isX ? c.curve.disp.slice(1) : c.curve.shear.slice(1); };
    const draw = () => { const ex = L.readExp(o.txt, o), c = R && R.cases[o.case], mx = src(c, o.mx, true), my = src(c, o.my, false), md = mx && my ? { d: mx.slice(0, Math.min(mx.length, my.length)), f: my.slice(0, Math.min(mx.length, my.length)) } : null; const ser = [];
      if (ex.d.length) ser.push({ name: `${o.name} (experiment)`, x: ex.d.map(v => 1000 * v), y: ex.f, color: '#222', w: 1.4 }); if (md) ser.push({ name: `OpenSees — ${o.case}${o.mx !== 'control displacement' || o.my !== 'base shear' ? ` (${o.mx.replace('mon:', '')} / ${o.my.replace('mon:', '')})` : ''}`, x: md.d.map(v => 1000 * v), y: md.f, color: '#d9480f', w: 1.8 });
      L.plot(cv, ser, { xl: 'displacement (mm)', yl: 'force (kN)' }); res.innerHTML = '';
      const cmp = md && ex.d.length > 1 ? L.compare(ex, md) : null;
      if (cmp) { const tb = h('table', { class: 't' }, h('tr', {}, ...['Quantity', 'Experiment', 'OpenSees', 'Difference (%)'].map(x => h('th', {}, x)))); cmp.rows.forEach(r => tb.append(h('tr', {}, h('td', { class: 'l' }, r[0]), ...r.slice(1).map(v => h('td', {}, v == null ? '—' : (+v).toPrecision(4)))))); res.append(tb); }
      else res.append(h('div', { class: 'small muted' }, cs.length ? 'Paste or import the measured force–displacement data to compare.' : 'Run a Pushover case (cyclic protocol) first, then compare.')); };
    const monK = () => { const c = R && R.cases[o.case]; return c && c.mon && c.mon.series ? Object.keys(c.mon.series).map(n => 'mon:' + n) : []; };
    o.mx = o.mx || 'control displacement'; o.my = o.my || 'base shear';
    const form = D.form(o, [['case', 'OpenSees case', 'select', cs.length ? cs : ['']], ['mx', 'OpenSees x (displacement)', 'select', () => ['control displacement', ...monK()]], ['my', 'OpenSees y (force)', 'select', () => ['base shear', ...monK()]], ['name', 'Test name', 'text'], ['dUnit', 'Test displacement unit', 'select', ['mm', 'm', 'drift']], ['h', 'Height for drift', 'num', 'm', x => x.dUnit === 'drift'], ['fUnit', 'Test force unit', 'select', ['kN', 'N', 'MN']],
      ['flipD', 'Reverse displacement sign', 'check'], ['flipF', 'Reverse force sign', 'check']], () => draw());
    const ta = TA({ rows: 7, style: { width: '100%', fontFamily: 'monospace' }, placeholder: 'displacement  force   (or: step  displacement  force)\n0  0\n2.1  45.3\n…', oninput: e => { o.txt = e.target.value; draw(); } }, o.txt);
    D.open('Compare with experiment (laboratory test validation)', h('div', {}, form, h('h4', {}, 'Measured force–displacement (paste columns from Excel, or import CSV)'), ta,
      h('div', { class: 'btns' }, h('button', { class: 'btn', onclick: () => App.pickFile('.csv,.txt,.dat', t => { o.txt = t; ta.value = t; draw(); }) }, 'Import CSV / TXT…')), cv, res,
      h('div', { class: 'note' }, 'The OpenSees curve is the control displacement against the base shear, or any two monitoring points (for example an LVDT against a load cell) to compare one laboratory instrument. Energy = ∫F du over the whole record (dissipated energy plus the elastic energy left at the end). Initial stiffness = secant to the first point at 40 % of the peak force. The experiment is saved with the model and shown in the structural report.')),
      [h('button', { class: 'btn', onclick: () => D.cancel() }, 'Close'), h('button', { class: 'btn pri', onclick: () => { m.experiments = [{ name: o.name, case: o.case, mx: o.mx, my: o.my, txt: o.txt, dUnit: o.dUnit, fUnit: o.fUnit, flipD: o.flipD, flipF: o.flipF, h: o.h }]; D.commit ? D.commit() : D.close(); App.toast && App.toast('Experiment saved with the model'); } }, 'Save with model')], '900px');
    setTimeout(draw, 0);
  };
})(typeof window !== 'undefined' ? window : globalThis);
