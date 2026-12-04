/* OpenSees Studio — X4: existing materials (ASCE 41-17 Chapter 6 and §10.2 / §9.2).
   Per material, the expected strength used in the analysis comes either from
     · a specified / lower-bound value × the factor of ASCE 41-17 Table 10-1 (concrete f′c 1.50, reinforcing steel fy 1.25) or of
       Chapter 9 for structural steel (program default 1.10 — the code factor depends on the year and grade, verify), or
     · test results: expected = mean, lower bound = mean − one standard deviation (sample standard deviation, n − 1).
   The knowledge factor κ (ASCE 41-17 §6.2.4, Table 6-1: minimum 0.75, usual 1.0, comprehensive 1.0; minimum knowledge only with
   linear procedures) is stored in the model settings and multiplies the component capacities in the acceptance checks (X5).
   Apply replaces f′c / fy (and fu) of the materials by the expected values and keeps the specified values, so Restore can put them back.
   Concrete E is updated to 4700√f′ce (ACI 318-19 §19.2.2.1b) when chosen. Units: MPa. */
(function (G) {
  const OS = G.OS; const X = OS.Exist = {};
  X.FACTOR = { Concrete: 1.5, Rebar: 1.25, Steel: 1.1 };
  X.KAPPA = { minimum: 0.75, usual: 1.0, comprehensive: 1.0 };
  X.key = (mt) => mt.type === 'Concrete' ? 'fc' : 'fy';
  X.kinds = (m) => (m.materials || []).filter(mt => ['Concrete', 'Rebar', 'Steel'].includes(mt.type));
  X.opts = (m) => { const e = (m.settings && m.settings.existing) || {}; return { level: e.level || 'usual', kappa: e.kappa ?? '', updE: e.updE !== false, mats: e.mats || {} }; };
  X.kappa = (m) => { const o = X.opts(m); return +o.kappa > 0 ? +o.kappa : X.KAPPA[o.level] ?? 1; };
  X.stats = (vals) => {
    const v = (vals || []).map(Number).filter(x => isFinite(x) && x > 0), n = v.length; if (!n) return null;
    const mean = v.reduce((a, b) => a + b, 0) / n, sd = n > 1 ? Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1)) : 0;
    return { n, mean, sd, cov: sd / mean, lb: mean - sd };
  };
  X.parse = (s) => String(s || '').split(/[\s,;]+/).map(Number).filter(x => isFinite(x) && x > 0);
  // derived values of one material: { spec, lb, exp, src, warn[] }
  X.derive = (m, mt) => {
    const e = X.opts(m).mats[mt.name] || {}, k = X.key(mt), spec = +((mt.existOrig || {})[k] ?? mt[k]), warn = [];
    if (e.mode === 'tests') {
      const st = X.stats(e.tests); if (!st) return { spec, lb: spec, exp: spec, src: 'no test values (specified value kept)', warn: ['no valid test values'] };
      if (st.n < 3) warn.push(`only ${st.n} test(s): the statistics are not reliable (use more tests)`);
      if (st.cov > 0.2) warn.push(`COV ${(st.cov * 100).toFixed(0)} % > 20 %: scatter is large, consider more tests or sub-dividing the building`);
      return { spec, lb: st.lb, exp: st.mean, src: `tests: n ${st.n}, mean ${st.mean.toFixed(1)}, sd ${st.sd.toFixed(1)}, COV ${(st.cov * 100).toFixed(0)} %`, warn, st };
    }
    const lb = +e.lb > 0 ? +e.lb : spec, f = +e.factor > 0 ? +e.factor : X.FACTOR[mt.type];
    return { spec, lb, exp: lb * f, src: `lower bound × ${f}` + (+e.factor > 0 ? ' (user factor)' : mt.type === 'Steel' ? ' (program default for structural steel — verify by year and grade)' : ' (ASCE 41-17 Table 10-1)'), warn };
  };
  X.used = (m) => X.kinds(m).filter(mt => X.opts(m).mats[mt.name] && X.opts(m).mats[mt.name].mode && X.opts(m).mats[mt.name].mode !== 'none');
  X.apply = (m) => {
    const o = X.opts(m), done = [];
    X.used(m).forEach(mt => {
      const k = X.key(mt), d = X.derive(m, mt);
      if (!mt.existOrig) mt.existOrig = { [k]: mt[k], fu: mt.fu, E: mt.E };
      const r = d.exp / (+mt.existOrig[k] || d.exp);
      mt[k] = +d.exp.toFixed(2);
      if (k === 'fy' && mt.existOrig.fu) mt.fu = +Math.max(mt.existOrig.fu * r, mt.fy * 1.01).toFixed(2);
      if (k === 'fc' && o.updE) mt.E = Math.round(4700 * Math.sqrt(mt.fc)); else if (k === 'fc') mt.E = mt.existOrig.E;
      mt.existLB = +d.lb.toFixed(2); done.push(`${mt.name}: ${k} ${(+mt.existOrig[k]).toFixed(1)} → ${mt[k]} MPa`);
    });
    return done;
  };
  X.restore = (m) => { const out = []; (m.materials || []).forEach(mt => { if (!mt.existOrig) return; const k = X.key(mt); Object.keys(mt.existOrig).forEach(q => { if (mt.existOrig[q] !== undefined) mt[q] = mt.existOrig[q]; }); delete mt.existOrig; delete mt.existLB; out.push(`${mt.name}: ${k} = ${mt[k]} MPa`); }); return out; };
  X.warnings = (m) => {
    const o = X.opts(m), w = [];
    const nl = (m.cases || []).some(c => ['Pushover', 'TimeHistory', 'NonlinearStatic', 'Cyclic'].includes(c.type) && c.run !== 'tidak');
    if (X.used(m).length && o.level === 'minimum' && nl) w.push('Minimum knowledge level: ASCE 41-17 Table 6-1 allows only the linear procedures — collect usual-level data for pushover / time-history assessment.');
    X.used(m).forEach(mt => X.derive(m, mt).warn.forEach(t => w.push(`${mt.name}: ${t}`)));
    if (X.used(m).some(mt => !mt.existOrig)) w.push('Expected strengths are defined but not applied to the materials yet (Apply).');
    return w;
  };
  X.table = (m) => {
    const rows = X.kinds(m).map(mt => { const e = X.opts(m).mats[mt.name] || {}, d = X.derive(m, mt), k = X.key(mt);
      return [mt.name, mt.type, k === 'fc' ? 'f′c' : 'fy', r1(d.spec), e.mode === 'tests' ? 'tests' : e.mode === 'factor' ? 'lower bound × factor' : 'not used', r1(d.lb), r1(d.exp), r1(mt[k]), mt.existOrig ? 'yes' : 'no', e.mode && e.mode !== 'none' ? d.src : '', d.warn.join('; ')]; });
    return { head: ['Material', 'Type', 'Property', 'Specified (MPa)', 'Source', 'Lower bound (MPa)', 'Expected (MPa)', 'In the model now (MPa)', 'Applied', 'Basis', 'Warnings'], rows,
      note: `Knowledge level ${X.opts(m).level}, κ = ${X.kappa(m)} (ASCE 41-17 §6.2.4, Table 6-1). Expected strength from tests = mean, lower bound = mean − 1 standard deviation; from specified values × ASCE 41-17 Table 10-1 factors (concrete 1.50, reinforcing steel 1.25). ` +
        'κ multiplies the component capacities in the ASCE 41 acceptance checks; deformation-controlled actions use expected strengths, force-controlled actions lower-bound strengths. ' + X.warnings(m).join(' ') };
  };
  const r1 = v => isFinite(v) ? +(+v).toFixed(1) : '';
  X.dialog = () => {
    const App = OS.App, m = App.M, h = OS.h, D = OS.Dlg; m.settings = m.settings || {};
    const st = JSON.parse(JSON.stringify(X.opts(m))), mats = X.kinds(m); if (!mats.length) return OS.say('No concrete, rebar or steel materials in the model.');
    const box = h('div'), tb = h('table', { class: 'grid' }), info = h('div', { class: 'small' });
    const save = () => { m.settings.existing = { level: st.level, kappa: st.kappa === '' ? '' : +st.kappa, updE: st.updE, mats: st.mats }; };
    const draw = () => {
      tb.innerHTML = ''; tb.append(h('tr', {}, ...['Material', 'Type', 'Specified', 'Source', 'Lower bound (MPa)', 'Factor', 'Test values (MPa, comma separated)', 'Expected'].map(t => h('th', {}, t))));
      mats.forEach(mt => { const e = st.mats[mt.name] = st.mats[mt.name] || { mode: 'none' };
        const sel = h('select', { onchange: ev => { e.mode = ev.target.value; save(); draw(); } }, ...[['none', 'not used'], ['factor', 'lower bound × factor'], ['tests', 'test results']].map(([v, t]) => h('option', { value: v }, t))); sel.value = e.mode || 'none';
        const inp = (key, ph, w) => h('input', { value: Array.isArray(e[key]) ? e[key].join(', ') : (e[key] ?? ''), placeholder: ph, style: { width: w }, onchange: ev => { e[key] = key === 'tests' ? X.parse(ev.target.value) : ev.target.value; save(); draw(); } });
        save(); const d = X.derive(m, mt);
        tb.append(h('tr', {}, h('td', {}, mt.name), h('td', {}, mt.type), h('td', {}, `${X.key(mt) === 'fc' ? 'f′c' : 'fy'} ${r1(d.spec)}`), h('td', {}, sel),
          h('td', {}, e.mode === 'factor' ? inp('lb', String(r1(d.spec)), '80px') : ''), h('td', {}, e.mode === 'factor' ? inp('factor', String(X.FACTOR[mt.type]), '60px') : ''),
          h('td', {}, e.mode === 'tests' ? inp('tests', 'e.g. 18.2, 21.5, 19.8', '220px') : ''), h('td', { title: d.src + (d.warn.length ? '\n' + d.warn.join('\n') : '') }, e.mode && e.mode !== 'none' ? `${r1(d.exp)}${d.warn.length ? ' ⚠' : ''}` : '')));
      });
      info.innerHTML = ''; X.warnings(m).forEach(t => info.append(h('div', { class: 'note' }, t)));
    };
    const lvl = h('select', { onchange: e => { st.level = e.target.value; save(); draw(); } }, ...['minimum', 'usual', 'comprehensive'].map(v => h('option', { value: v }, `${v} (κ = ${X.KAPPA[v]})`))); lvl.value = st.level;
    const kap = h('input', { value: st.kappa, placeholder: 'auto', style: { width: '70px' }, onchange: e => { st.kappa = e.target.value; save(); } });
    const upd = h('input', { type: 'checkbox', checked: st.updE, onchange: e => { st.updE = e.target.checked; save(); } });
    box.append(h('div', { style: { display: 'flex', gap: '14px', alignItems: 'center', marginBottom: '8px', flexWrap: 'wrap' } }, h('label', {}, 'Knowledge level ', lvl), h('label', {}, 'κ override ', kap), h('label', {}, upd, ' update concrete E = 4700√f′ce')), tb, info,
      h('div', { class: 'small muted', style: { marginTop: '6px' } }, 'Expected = mean of the tests, lower bound = mean − 1 standard deviation; or specified × ASCE 41-17 Table 10-1 (concrete 1.50, rebar 1.25). Apply writes the expected values into the materials (the specified values are kept for Restore).'));
    draw();
    const msg = (t, l) => OS.say(t + (l.length ? ':\n' + l.join('\n') : ' — nothing to change.'));
    D.open('Existing Materials & Knowledge Factor (ASCE 41-17)', box, [
      h('button', { class: 'btn', onclick: () => { App.snapshot && App.snapshot(); save(); const l = X.restore(m); App.refreshAll && App.refreshAll(); msg('Specified values restored', l); D.close(); } }, 'Restore specified values'),
      h('button', { class: 'btn', onclick: () => { save(); D.close(); OS.Tables.view(['Existing material properties (ASCE 41-17)']); } }, 'Show table'),
      h('button', { class: 'btn pri', onclick: () => { App.snapshot && App.snapshot(); save(); const l = X.apply(m); App.refreshAll && App.refreshAll(); msg('Expected strengths applied', l); D.close(); } }, 'Apply expected strengths')], 'min(1100px,98vw)');
  };
  if (OS.Tables && OS.Tables.add) OS.Tables.add('Model', 'Property Definitions', 'Existing material properties (ASCE 41-17)', ({ m }) => X.table(m), { idCol: 0 });
})(typeof window !== 'undefined' ? window : globalThis);
