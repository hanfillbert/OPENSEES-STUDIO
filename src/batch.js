/* OpenSees Studio — C3 / C4: Monte Carlo (Latin hypercube) and parametric batch runs.
   Every run is a copy of the model with changed inputs: factors on f'c, fy, mass and damping (Monte Carlo), or any list of
   parameters from a pasted table (parametric study). The runs go to the local OpenSees server of the desktop app (several at a
   time) or are exported as a folder of scripts with run_all.py. Only a summary of each run is kept (peak drift, residual drift,
   floor acceleration, base shear, roof displacement, collapse), with statistics and a rank-correlation sensitivity table.
   Units: kN, m, s; f'c, fy in MPa. */
(function (G) {
  const OS = G.OS, h = OS.h;
  const B = OS.Batch = {};
  // ---------- sampling ----------
  B.rng = (seed) => { let a = (seed >>> 0) || 1; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };
  B.zInv = (p) => { // inverse standard normal (Acklam's rational approximation, |rel. error| < 1.2e-9)
    const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.3577518672690, -30.66479806614716, 2.506628277459239],
      b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572],
      c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783],
      d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416], pl = 0.02425;
    if (p < pl) { const q = Math.sqrt(-2 * Math.log(p)); return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
    if (p > 1 - pl) { const q = Math.sqrt(-2 * Math.log(1 - p)); return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
    const q = p - 0.5, r = q * q; return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
  };
  // value of a variable at probability u: normal (mean, CoV), lognormal (median, β), uniform (lo, hi)
  B.quant = (v, u) => v.dist === 'uniform' ? v.lo + u * (v.hi - v.lo) : v.dist === 'lognormal' ? v.median * Math.exp(v.beta * B.zInv(u)) : v.mean * (1 + v.cov * B.zInv(u));
  // Latin hypercube: one sample in each of n equal-probability strata per variable, strata shuffled independently
  B.lhs = (vars, n, seed = 1) => {
    const r = B.rng(seed), cols = vars.map(v => { const u = Array.from({ length: n }, (_, i) => (i + r()) / n); for (let i = n - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [u[i], u[j]] = [u[j], u[i]]; } return u.map(x => B.quant(v, x)); });
    return Array.from({ length: n }, (_, i) => Object.fromEntries(vars.map((v, k) => [v.key, +cols[k][i].toPrecision(6)])));
  };
  // Monte Carlo variables (program defaults — set them from your material tests / the literature; verify)
  B.mcDefaults = () => [
    { key: 'fcF', label: "f'c factor (all concrete)", dist: 'lognormal', median: 1.0, beta: 0.15, on: true },
    { key: 'fyF', label: 'fy factor (rebar and steel)', dist: 'lognormal', median: 1.0, beta: 0.08, on: true },
    { key: 'massF', label: 'Mass factor', dist: 'normal', mean: 1.0, cov: 0.10, on: true },
    { key: 'zeta', label: 'Damping ratio ζ (time histories)', dist: 'uniform', lo: 0.02, hi: 0.05, on: true }];

  // ---------- variants ----------
  // keys: fcF, fyF, massF, zeta (factors / values) and direct paths: mat:<name>.<prop>, sec:<name>.<prop>, shell:<name>.<prop>,
  // case:<name>.<prop>, func:<name>.<prop>
  B.apply = (M0, x) => {
    const M = OS.clone(M0), rep = [];
    Object.entries(x).forEach(([k, v]) => {
      if (k === 'fcF') M.materials.forEach(m => { if (m.type === 'Concrete' && m.fc) { m.fc = +(m.fc * v).toFixed(3); if (m.E) m.E = Math.round(m.E * Math.sqrt(v)); } });
      else if (k === 'fyF') M.materials.forEach(m => { if ((m.type === 'Rebar' || m.type === 'Steel') && m.fy) { m.fy = +(m.fy * v).toFixed(3); if (m.fu) m.fu = +Math.max(m.fy, m.fu * v).toFixed(3); } });
      else if (k === 'zeta') M.cases.forEach(c => { if (['TimeHistory', 'IDA', 'ColumnRemoval'].includes(c.type)) c.damping = v; });
      else if (k === 'massF') M._massF = v;
      else { const m = k.match(/^(mat|sec|shell|case|func):(.+)\.(\w+)$/); if (!m) { rep.push('unknown parameter ' + k); return; }
        const list = { mat: M.materials, sec: M.frameSections, shell: M.shellSections, case: M.cases, func: M.functions }[m[1]], o = (list || []).find(q => q.name === m[2]);
        if (!o) { rep.push(`${m[1]} '${m[2]}' not found`); return; } o[m[3]] = isNaN(+v) || v === '' ? v : +v; }
    });
    return { M, rep };
  };
  B.script = (M, cases) => {
    const f = M._massF || 1; delete M._massF; const a = OS.buildAnalysis(M);
    if (f !== 1) Object.keys(a.masses || {}).forEach(t => { const v = a.masses[t]; a.masses[t] = Array.isArray(v) ? v.map(q => q * f) : v * f; });
    return OS.RUNNER_PY.replace('__MODEL_JSON__', () => JSON.stringify(a).replace(/'''/g, "' ''"));
  };

  // ---------- summary of one run (engineering demand parameters per case) ----------
  const vals = o => o ? Object.values(o).map(Number).filter(isFinite) : [], mx = a => a.length ? Math.max(...a.map(Math.abs)) : null;
  B.edp = (r) => {
    if (!r) return null; const o = { ok: r.ok !== false, collapse: !!r.collapse };
    o.drift = r.driftEnv ? mx(vals(r.driftEnv)) : r.stories ? mx(r.stories.flatMap(s => [s.driftX || 0, s.driftY || 0])) : null;
    o.resid = r.residualDrift ? mx(vals(r.residualDrift)) : null; o.pfa = r.pfa ? mx(vals(r.pfa)) : null;
    if (r.curve) { o.V = mx(r.curve.shear); o.roof = mx(r.curve.disp); }
    else { const b = r.base && (r.base.max || r.base); o.V = Array.isArray(b) ? mx(b.slice(0, 2)) : null;
      if (r.stories && r.stories.length) { const t = r.stories.reduce((a, s) => (s.z > a.z ? s : a)); o.roof = mx([t.ux || 0, t.uy || 0]); } }
    return o;
  };
  B.summary = (R, cases) => Object.fromEntries((cases || Object.keys(R.cases)).filter(k => R.cases[k]).map(k => [k, B.edp(R.cases[k])]));

  // ---------- statistics ----------
  B.EDPS = [['drift', 'Peak story drift'], ['resid', 'Residual drift'], ['pfa', 'Peak floor accel. (g)'], ['V', 'Peak base shear (kN)'], ['roof', 'Roof disp. (m)']];
  B.stats = (xs) => { const a = xs.filter(v => v != null && isFinite(v)).sort((p, q) => p - q), n = a.length; if (!n) return null;
    const mean = a.reduce((s, v) => s + v, 0) / n, sd = n > 1 ? Math.sqrt(a.reduce((s, v) => s + (v - mean) ** 2, 0) / (n - 1)) : 0, pct = p => { const i = p * (n - 1), lo = Math.floor(i); return a[lo] + (a[Math.min(n - 1, lo + 1)] - a[lo]) * (i - lo); };
    return { n, mean, sd, cov: mean ? sd / Math.abs(mean) : 0, min: a[0], p16: pct(0.16), p50: pct(0.5), p84: pct(0.84), max: a[n - 1] }; };
  const rank = a => { const idx = a.map((v, i) => [v, i]).sort((p, q) => p[0] - q[0]), r = new Array(a.length); let i = 0; while (i < idx.length) { let j = i; while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j++; for (let k = i; k <= j; k++) r[idx[k][1]] = (i + j) / 2; i = j + 1; } return r; };
  B.spearman = (x, y) => { const ok = x.map((v, i) => v != null && y[i] != null && isFinite(v) && isFinite(y[i])), X = rank(x.filter((_, i) => ok[i])), Y = rank(y.filter((_, i) => ok[i])), n = X.length; if (n < 3) return null;
    const mx_ = X.reduce((s, v) => s + v, 0) / n, my = Y.reduce((s, v) => s + v, 0) / n; let sxy = 0, sx = 0, sy = 0; for (let i = 0; i < n; i++) { sxy += (X[i] - mx_) * (Y[i] - my); sx += (X[i] - mx_) ** 2; sy += (Y[i] - my) ** 2; }
    return sx && sy ? sxy / Math.sqrt(sx * sy) : 0; };

  // ---------- tables ----------
  const f = (v, d = 4) => v == null || !isFinite(v) ? '' : +(+v).toPrecision(d);
  B.data = () => (OS.App && OS.App.M && OS.App.M.batch) || null;
  B.tblRuns = (bt) => { if (!bt || !bt.runs.length) return { head: [], rows: [], note: 'No batch / Monte Carlo runs yet (Analyze › Monte Carlo / Parametric Runs).' };
    const head = ['Run', ...bt.params, 'Case', ...B.EDPS.map(e => e[1]), 'Collapse', 'Status'], rows = [];
    bt.runs.forEach(r => Object.entries(r.edp || { '—': null }).forEach(([k, e]) => rows.push([r.id, ...bt.params.map(p => r.x[p]), k, ...B.EDPS.map(([q]) => f(e && e[q])), e && e.collapse ? 'yes' : '', r.err || (e && e.ok === false ? 'not converged' : 'OK')])));
    return { head, rows, note: `${bt.kind === 'mc' ? 'Monte Carlo, Latin hypercube, seed ' + bt.seed : 'Parametric study'} · ${bt.runs.length} runs · ${bt.time || ''}` }; };
  B.tblStats = (bt) => { if (!bt || !bt.runs.length) return { head: [], rows: [] }; const rows = [], cases = [...new Set(bt.runs.flatMap(r => Object.keys(r.edp || {})))];
    cases.forEach(k => B.EDPS.forEach(([q, lab]) => { const s = B.stats(bt.runs.map(r => r.edp && r.edp[k] ? r.edp[k][q] : null)); if (s) rows.push([k, lab, s.n, f(s.mean), f(s.sd), f(s.cov, 3), f(s.min), f(s.p16), f(s.p50), f(s.p84), f(s.max)]); }));
    const col = cases.map(k => [k, bt.runs.filter(r => r.edp && r.edp[k] && r.edp[k].collapse).length]).filter(c => c[1]);
    return { head: ['Case', 'Response', 'n', 'Mean', 'Std. dev.', 'CoV', 'Min', '16 %', 'Median', '84 %', 'Max'], rows, note: col.length ? 'Collapsed runs: ' + col.map(c => `${c[0]} ${c[1]}`).join(', ') + ' (their drift is included as recorded).' : '' }; };
  B.tblSens = (bt) => { if (!bt || bt.runs.length < 3) return { head: [], rows: [], note: 'At least 3 runs are needed.' }; const rows = [], cases = [...new Set(bt.runs.flatMap(r => Object.keys(r.edp || {})))];
    cases.forEach(k => B.EDPS.forEach(([q, lab]) => { const y = bt.runs.map(r => r.edp && r.edp[k] ? r.edp[k][q] : null); if (!y.some(v => v != null)) return;
      const cs = bt.params.map(p => B.spearman(bt.runs.map(r => +r.x[p]), y)); rows.push([k, lab, ...cs.map(c => c == null ? '' : +c.toFixed(3))]); }));
    return { head: ['Case', 'Response', ...bt.params.map(p => 'ρs ' + p)], rows, note: 'Spearman rank correlation between each input and each response (−1 … +1): the larger |ρs|, the more that input drives the response.' }; };
  if (OS.Tables && OS.Tables.add) {
    OS.Tables.add('Results', 'Batch / Monte Carlo', 'Batch runs: inputs and responses', ({ m }) => B.tblRuns(m.batch));
    OS.Tables.add('Results', 'Batch / Monte Carlo', 'Batch statistics', ({ m }) => B.tblStats(m.batch));
    OS.Tables.add('Results', 'Batch / Monte Carlo', 'Batch sensitivity (rank correlation)', ({ m }) => B.tblSens(m.batch));
  }

  // ---------- run plan ----------
  B.parseTable = (txt) => { const L = String(txt || '').trim().split(/\r?\n/).filter(l => l.trim()), sp = l => l.split(/\t|;|,/).map(s => s.trim()); if (L.length < 2) return [];
    const hd = sp(L[0]); return L.slice(1).map(l => { const c = sp(l); return Object.fromEntries(hd.map((k, i) => [k, isNaN(+c[i]) || c[i] === '' ? c[i] : +c[i]])); }); };
  // Python driver for the exported folder: runs every run_<i>.py (in parallel), keeps the summary only, writes batch_summary.json
  B.DRIVER = `# OpenSees Studio batch driver: python run_all.py [processes]
import json, os, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
HERE = os.path.dirname(os.path.abspath(__file__))
PLAN = json.load(open(os.path.join(HERE, 'batch_plan.json'), encoding='utf-8'))
def mx(a):
    a = [abs(float(v)) for v in a if v is not None]
    return max(a) if a else None
def edp(r):
    o = {'ok': r.get('ok', True) is not False, 'collapse': bool(r.get('collapse'))}
    st = r.get('stories') or []
    o['drift'] = mx((r.get('driftEnv') or {}).values()) if r.get('driftEnv') else mx([d for s in st for d in (s.get('driftX', 0), s.get('driftY', 0))])
    o['resid'] = mx((r.get('residualDrift') or {}).values()) if r.get('residualDrift') else None
    o['pfa'] = mx((r.get('pfa') or {}).values()) if isinstance(r.get('pfa'), dict) else None
    if r.get('curve'):
        o['V'], o['roof'] = mx(r['curve']['shear']), mx(r['curve']['disp'])
    else:
        b = r.get('base') or []
        b = b.get('max', []) if isinstance(b, dict) else b
        o['V'] = mx(b[:2])
        if st:
            t = max(st, key=lambda s: s.get('z', 0))
            o['roof'] = mx([t.get('ux', 0), t.get('uy', 0)])
    return o
def one(run):
    py = os.path.join(HERE, 'run_%d.py' % run['id'])
    out = dict(id=run['id'], x=run['x'])
    try:
        subprocess.run([sys.executable, py, '--cases=' + ','.join(PLAN['cases']), '--no-tests'], cwd=HERE, capture_output=True, timeout=PLAN.get('timeout', 36000))
        R = json.load(open(os.path.join(HERE, 'run_%d_results.json' % run['id']), encoding='utf-8'))
        out['edp'] = {k: edp(R['cases'][k]) for k in PLAN['cases'] if k in R['cases']}
        if not PLAN.get('keep'):
            os.remove(os.path.join(HERE, 'run_%d_results.json' % run['id']))
    except Exception as e:
        out['err'] = str(e)
    print('run %d done' % run['id'], flush=True)
    return out
if __name__ == '__main__':
    n = int(sys.argv[1]) if len(sys.argv) > 1 else max(1, (os.cpu_count() or 2) - 1)
    with ThreadPoolExecutor(n) as ex:
        runs = list(ex.map(one, PLAN['runs']))
    PLAN['runs'] = runs
    json.dump(dict(PLAN, format='opensees-studio-batch'), open(os.path.join(HERE, 'batch_summary.json'), 'w', encoding='utf-8'))
    print('batch_summary.json written: open it in OpenSees Studio (Analyze > Monte Carlo / Parametric Runs > Load summary)')
`;
  B.plan = (M, o) => { const xs = o.kind === 'mc' ? B.lhs(o.vars.filter(v => v.on), +o.n || 20, +o.seed || 1) : B.parseTable(o.table);
    if (!xs.length) throw new Error(o.kind === 'mc' ? 'Choose at least one variable.' : 'Paste a table: a header row with parameter names, then one row per run.');
    const cases = String(o.cases || '').split(',').map(s => s.trim()).filter(Boolean); if (!cases.length) throw new Error('Choose the load cases to run.');
    return { kind: o.kind, seed: +o.seed || 1, cases, params: Object.keys(xs[0]), runs: xs.map((x, i) => ({ id: i + 1, x })) }; };
  B.exportZip = (M, plan) => { const files = [{ name: 'run_all.py', data: B.DRIVER }, { name: 'batch_plan.json', data: JSON.stringify(Object.assign({}, plan, { time: new Date().toISOString().slice(0, 16) })) }], warn = new Set();
    plan.runs.forEach(r => { const v = B.apply(M, r.x); v.rep.forEach(w => warn.add(w)); files.push({ name: `run_${r.id}.py`, data: B.script(v.M, plan.cases) }); });
    return { blob: OS.XLSX.zip(files, 'application/zip'), warn: [...warn] }; };
  B.load = (M, txt) => { const o = typeof txt === 'string' ? JSON.parse(txt) : txt; if (o.format !== 'opensees-studio-batch') throw new Error('Not a batch summary file.'); M.batch = { kind: o.kind, seed: o.seed, cases: o.cases, params: o.params, runs: o.runs, time: o.time }; return M.batch; };
  // desktop app: run on the local server, nPar at a time, keep the summaries only
  B.runLocal = async (M, plan, nPar, onProg) => {
    const api = async (p, body) => { const r = await fetch(p, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}); if (!r.ok) throw new Error(r.status); return r.json(); };
    const group = 'batch_' + new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14), out = [], queue = plan.runs.slice(); let done = 0; B._stop = false;
    const worker = async () => { while (queue.length && !B._stop) { const r = queue.shift(), v = B.apply(M, r.x), res = { id: r.id, x: r.x };
      try { const j = await api('/api/run', { name: `${M.name || 'model'}_run${r.id}`, script: B.script(v.M, plan.cases), args: ['--cases=' + plan.cases.join(','), '--no-tests'], group });
        let s; do { await new Promise(q => setTimeout(q, 1500)); s = await api(`/api/status?id=${j.id}&since=1e9&ssince=1e9`); } while (s.state === 'running' && !B._stop);
        const R = await (await fetch('/api/result?id=' + j.id)).json(); res.edp = B.summary(R, plan.cases); } catch (e) { res.err = String(e.message || e); }
      out.push(res); done++; onProg && onProg(done, plan.runs.length); } };
    await Promise.all(Array.from({ length: Math.max(1, nPar) }, worker));
    M.batch = Object.assign({}, plan, { runs: out.sort((a, b) => a.id - b.id), time: new Date().toISOString().slice(0, 16) }); return M.batch; };

  // ---------- dialog ----------
  B.dialog = () => {
    const App = OS.App, M = App.M, D = OS.Dlg, st = Object.assign({ kind: 'mc', n: 20, seed: 1, cases: (M.cases.find(c => ['TimeHistory', 'Pushover'].includes(c.type)) || {}).name || '', table: '', par: 2 }, M.batchOpts || {});
    st.vars = st.vars || B.mcDefaults(); const body = h('div'), info = h('div', { class: 'small', style: { marginTop: '6px', fontWeight: '600' } });
    const draw = () => { body.innerHTML = ''; M.batchOpts = st;
      body.append(D.form(st, [['kind', 'Type', 'select', ['mc', 'table']], ['cases', 'Load cases to run (comma-separated; their gravity cases are included)', 'text'], ['n', 'Number of samples', 'num', '', x => x.kind === 'mc'], ['seed', 'Random seed', 'num', '', x => x.kind === 'mc'], ['par', 'Runs at the same time (desktop app)', 'num']], () => draw()));
      if (st.kind === 'mc') { const tb = h('table', { class: 't' }, h('tr', {}, ...['On', 'Variable', 'Distribution', 'Parameters'].map(t => h('th', {}, t))));
        st.vars.forEach(v => { const inp = (k) => h('input', { type: 'number', step: 'any', value: v[k], style: { width: '70px' }, onchange: e => { v[k] = +e.target.value; } });
          tb.append(h('tr', {}, h('td', {}, h('input', { type: 'checkbox', checked: v.on, onchange: e => { v.on = e.target.checked; } })), h('td', { class: 'l' }, v.label), h('td', {}, v.dist),
            h('td', {}, ...(v.dist === 'uniform' ? ['lo ', inp('lo'), ' hi ', inp('hi')] : v.dist === 'lognormal' ? ['median ', inp('median'), ' β ', inp('beta')] : ['mean ', inp('mean'), ' CoV ', inp('cov')])))); });
        body.append(tb, h('div', { class: 'note' }, 'Default distributions are program values to replace with your own data (verify). f′c also scales E by √factor.')); }
      else { const ta = h('textarea', { rows: 8, style: { width: '100%', fontFamily: 'monospace' }, oninput: e => { st.table = e.target.value; } }); ta.value = st.table || "fcF\tfyF\tsec:K400x400.b\n1.0\t1.0\t400\n0.8\t1.0\t450";
        st.table = ta.value; body.append(h('div', {}, 'Paste from Excel: header row = parameters (fcF, fyF, massF, zeta, mat:<name>.<prop>, sec:<name>.<prop>, shell:…, case:…, func:…), one row per run.'), ta); }
      body.append(info); };
    draw();
    const go = async (local) => { let plan; try { plan = B.plan(M, st); } catch (e) { return OS.say(e.message); }
      if (!local) { const z = B.exportZip(M, plan); App.download((M.name || 'model').replace(/\W+/g, '_') + '_batch.zip', z.blob, 'application/zip'); info.textContent = `${plan.runs.length} scripts exported. Unzip, run "python run_all.py", then Load summary (batch_summary.json).` + (z.warn.length ? ' Warnings: ' + z.warn.join('; ') : ''); return; }
      if (!(OS.Local && await OS.Local.detect())) return OS.say('Running needs the desktop app (local OpenSees). Use Export scripts instead.');
      info.textContent = `Running 0 / ${plan.runs.length}…`; await B.runLocal(M, plan, +st.par || 2, (d, n) => { info.textContent = `Running ${d} / ${n}…`; });
      info.textContent = 'Done.'; D.close(); OS.Tables.view(['Batch statistics', 'Batch sensitivity (rank correlation)', 'Batch runs: inputs and responses']); };
    D.open('Monte Carlo / Parametric Runs', body, [h('button', { class: 'btn', onclick: () => App.pickFile('.json', (txt) => { try { B.load(M, txt); D.close(); OS.Tables.view(['Batch statistics', 'Batch runs: inputs and responses']); } catch (e) { OS.say(e.message); } }) }, 'Load summary…'),
      h('button', { class: 'btn', onclick: () => { B._stop = true; } }, 'Stop'), h('button', { class: 'btn', onclick: () => go(false) }, 'Export scripts (.zip)'), h('button', { class: 'btn pri', onclick: () => go(true) }, 'Run (desktop app)')], '760px');
  };
})(typeof window !== 'undefined' ? window : globalThis);
