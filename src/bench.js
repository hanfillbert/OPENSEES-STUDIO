/* OpenSees Studio — C5: verification benchmarks with closed-form answers, run through the whole chain (model → analysis model →
   OpenSees → results) and reported as computed vs exact with the difference. Units: kN, m; E in MPa.
     B1 cantilever, tip load:              δ = H·L³ / (3EI)
     B2 simply supported beam, uniform w:  δmid = 5·w·L⁴ / (384EI)
     B3 cantilever with a tip mass:        T = 2π·√(m / k), k = 3EI / L³
     B4 cantilever, axial P + tip H, P-Δ:  δ = H·(tan αL − αL) / (α·P), α = √(P / EI)  (Timoshenko & Gere, beam-column)
   The experimental validation models (Noh et al. 2017) stay in test/val_noh2017.js. */
(function (G) {
  const OS = G.OS, h = OS.h;
  const BM = OS.Bench = {};
  const E = 25743, b = 400, I = (b / 1000) ** 4 / 12, EI = E * 1000 * I; // kN·m²
  const base = (name) => { const M = OS.newEmptyModel(); M.name = name; M.stories = [{ name: 'Base', elev: 0 }];
    M.materials = [{ name: 'E25743', type: 'Concrete', model: 'Concrete02', fc: 30, E, nu: 0.2, gamma: 0, ec0: 0.002, ecu: 0.0035, ftRatio: 0.1, lambda: 0.1 }];
    M.frameSections = [{ name: 'R400', shape: 'Rect', mat: 'E25743', b, h: b, behavior: 'Elastic', mod: { A: 1, I2: 1, I3: 1, J: 1 } }]; M.shellSections = [];
    M.patterns = [{ name: 'BM', type: 'Other', sw: 0 }, { name: 'MASS', type: 'SuperDead', sw: 0 }]; M.massSource = { selfWeight: false, patterns: [{ pat: 'MASS', sf: 1 }], dirs: [true, true, false] };
    M.combos = []; M.diaphragms = {}; return M; };
  const chain = (M, p0, p1, n, kind) => { const pts = Array.from({ length: n + 1 }, (_, k) => p0.map((v, d) => v + (p1[d] - v) * k / n)), ns = pts.map(p => OS.getNode(M, ...p));
    ns.slice(0, -1).forEach((a, k) => OS.addFrame(M, a, ns[k + 1], 'R400', kind)); return ns; };
  const fixAll = [1, 1, 1, 1, 1, 1];
  BM.list = [
    { id: 'B1', title: 'Cantilever column, tip load', quantity: 'Tip displacement ux (m)', ref: 'δ = HL³/(3EI)',
      make: () => { const M = base('Bench B1 cantilever'), ns = chain(M, [0, 0, 0], [0, 0, 3], 1, 'Column'); ns[0].restraint = fixAll; M.settings.pdelta = false;
        M.loads.nodal.push({ node: ns[1].id, pat: 'BM', F: [10, 0, 0, 0, 0, 0] }); M.cases = [{ name: 'B1', type: 'LinearStatic', loads: [{ pat: 'BM', sf: 1 }] }]; return M; },
      exact: () => 10 * 27 / (3 * EI), at: [0, 0, 3], dof: 0 },
    { id: 'B2', title: 'Simply supported beam, uniform load', quantity: 'Midspan deflection uz (m)', ref: 'δ = 5wL⁴/(384EI)',
      make: () => { const M = base('Bench B2 simple beam'), ns = chain(M, [0, 0, 0], [6, 0, 0], 6, 'Beam'); ns[0].restraint = [1, 1, 1, 1, 0, 0]; ns[6].restraint = [0, 1, 1, 0, 0, 0]; M.settings.pdelta = false;
        M.frames.forEach(f => M.loads.frame.push({ frame: f.id, pat: 'BM', dir: 'Gravity', w: 10 })); M.cases = [{ name: 'B2', type: 'LinearStatic', loads: [{ pat: 'BM', sf: 1 }] }]; return M; },
      exact: () => -5 * 10 * 6 ** 4 / (384 * EI), at: [3, 0, 0], dof: 2 },
    { id: 'B3', title: 'Cantilever with a tip mass, first period', quantity: 'Period T1 (s)', ref: 'T = 2π√(m/k), k = 3EI/L³',
      make: () => { const M = base('Bench B3 SDOF period'), ns = chain(M, [0, 0, 0], [0, 0, 3], 1, 'Column'); ns[0].restraint = fixAll; M.settings.pdelta = false;
        M.loads.nodal.push({ node: ns[1].id, pat: 'MASS', F: [0, 0, -500, 0, 0, 0] }); M.cases = [{ name: 'B3', type: 'Modal', nModes: 1 }]; return M; },
      exact: (M) => 2 * Math.PI * Math.sqrt((500 / (M.settings.g || 9.81)) / (3 * EI / 27)), modal: true },
    { id: 'B4', title: 'Cantilever beam-column, P-Δ (P = 0.3·Pcr)', quantity: 'Tip displacement ux (m)', ref: 'δ = H(tan αL − αL)/(αP)',
      make: () => { const M = base('Bench B4 P-Delta'), ns = chain(M, [0, 0, 0], [0, 0, 3], 10, 'Column'); ns[0].restraint = fixAll; M.settings.pdelta = true; const P = 0.3 * Math.PI ** 2 * EI / (4 * 9);
        M.loads.nodal.push({ node: ns[10].id, pat: 'BM', F: [10, 0, -P, 0, 0, 0] }); M.cases = [{ name: 'B4', type: 'NonlinearStatic', loads: [{ pat: 'BM', sf: 1 }], steps: 10 }]; return M; },
      exact: () => { const P = 0.3 * Math.PI ** 2 * EI / (4 * 9), a = Math.sqrt(P / EI); return 10 * (Math.tan(a * 3) - a * 3) / (a * P); }, at: [0, 0, 3], dof: 0, tol: 0.02 }];

  // value of one benchmark from its results
  BM.value = (bm, M, R) => { const r = R.cases[bm.id]; if (!r) return null;
    if (bm.modal) return r.modes && r.modes[0] ? r.modes[0].T : null;
    const nd = (R.model.nodes || []).find(n => Math.hypot(n[1] - bm.at[0], n[2] - bm.at[1], n[3] - bm.at[2]) < 1e-6); if (!nd) return null;
    const pick = o => o && o[nd[0]] ? o[nd[0]][bm.dof] : null; if (!r.disp) return null;
    if (!r.disp.max && !r.disp.min) return pick(r.disp); const a = pick(r.disp.max), b_ = pick(r.disp.min); return a == null ? b_ : b_ == null ? a : Math.abs(a) >= Math.abs(b_) ? a : b_; };
  BM.row = (bm, M, R) => { const v = BM.value(bm, M, R), ex = bm.exact(M), err = v == null ? null : (v - ex) / Math.abs(ex), tol = bm.tol || 0.005;
    return [bm.id, bm.title, bm.quantity, bm.ref, v == null ? '—' : +v.toPrecision(6), +ex.toPrecision(6), err == null ? '—' : +(100 * err).toFixed(3), err != null && Math.abs(err) <= tol ? 'PASS' : 'FAIL', `±${(100 * tol).toFixed(1)} %`]; };
  BM.HEAD = ['Id', 'Benchmark', 'Quantity', 'Closed form', 'OpenSees', 'Exact', 'Difference (%)', 'Result', 'Tolerance'];
  BM.table = (rows) => ({ head: BM.HEAD, rows, note: `E = ${E} MPa, 400 × 400 mm section (EI = ${EI.toFixed(1)} kN·m²). B4 uses geomTransf PDelta on 10 elements: the chord P-Δ converges to the beam-column solution as the mesh is refined (tolerance 2 %).` });

  // desktop app: run all on the local server and show the difference table
  BM.dialog = () => {
    const App = OS.App, D = OS.Dlg, out = h('div', { class: 'small' }, 'Each benchmark is a small model with a closed-form answer. Run them all (desktop app) or open one in the editor.');
    const list = h('div', {}, ...BM.list.map(bm => h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center', margin: '4px 0' } }, h('b', {}, bm.id), h('span', {}, `${bm.title} — ${bm.ref}`),
      h('button', { class: 'btn', onclick: () => { D.close(); App.snapshot && App.snapshot(); App.replaceModel(bm.make()); } }, 'Open'))));
    const run = async () => { if (!(OS.Local && await OS.Local.detect())) return OS.say('Running needs the desktop app (local OpenSees). Open a benchmark and run it with Analyze › Run.');
      const api = async (p, body) => { const r = await fetch(p, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}); if (!r.ok) throw new Error(r.status); return r.json(); };
      const rows = []; out.textContent = 'Running…';
      for (const bm of BM.list) { const M = bm.make(); try { const res = OS.makePython(M), j = await api('/api/run', { name: 'bench_' + bm.id, script: res.py, args: ['--no-tests'], group: 'bench' }); let s;
        do { await new Promise(q => setTimeout(q, 800)); s = await api(`/api/status?id=${j.id}&since=1e9&ssince=1e9`); } while (s.state === 'running');
        rows.push(BM.row(bm, M, await (await fetch('/api/result?id=' + j.id)).json())); } catch (e) { rows.push([bm.id, bm.title, bm.quantity, bm.ref, '—', +bm.exact(M).toPrecision(6), '—', 'ERROR ' + e.message, '']); } }
      const t = BM.table(rows), tb = h('table', { class: 't' }, h('tr', {}, ...t.head.map(x => h('th', {}, x))), ...t.rows.map(r => h('tr', {}, ...r.map(c => h('td', {}, String(c)))))); out.innerHTML = ''; out.append(tb, h('div', { class: 'note' }, t.note)); };
    D.open('Verification Benchmarks (closed-form)', h('div', {}, list, out), [h('button', { class: 'btn', onclick: () => D.close() }, 'Close'), h('button', { class: 'btn pri', onclick: run }, 'Run all (desktop app)')], '820px');
  };
})(typeof window !== 'undefined' ? window : globalThis);
