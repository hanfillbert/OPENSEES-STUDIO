/* OpenSees Studio — H4: design optimization by automatic design–analysis iterations.
   Each iteration: linear analysis (load cases used by the design and the drift check) → auto-design of all members (ACI 318-19 / AISC 360-16 + 341-16,
   OS.AutoDesign: least reinforcement for RC, lightest profile for steel) → apply → section sizing:
     · RC members without a solution are enlarged by 50 mm (columns b and h, beams h);
     · when the design drift Cd·Δ/(Ie·h) of a story exceeds the limit, the columns below that floor and the beams on it are stiffened
       (RC +50 mm, steel: next profile with Ix ≥ 1.3× the present one);
     · optionally RC members with a low D/C (< the chosen ratio, default 0.5) are reduced by 50 mm when the drift has margin
       (≥ 20 %), never below ACI 318-19 §18.7.2.1 (column ≥ 300 mm, b/h ≥ 0.4) / §18.6.2.1 (beam b ≥ min(0.3h, 250 mm)) and never a member that was enlarged.
   It stops when no member changes, all members pass and the drift is within the limit (or after the maximum number of iterations).
   Material quantities and an optional cost (unit prices × quantities) are recorded per iteration. Nonlinear drift targets are not part of the loop. */
(function (G) {
  const OS = G.OS; const O = OS.Optim = {};
  const STEP = 50;

  // design drift per story (max over the linear cases and the combinations, × Cd/Ie) and the limit
  O.drift = (m, R) => {
    const T = OS.Tables, dr = T && T.driftRule ? T.driftRule(m, true) : { amp: 1, lim: 0.02 }, by = {};
    const take = (sts) => (sts || []).forEach(s => { const v = Math.max(Math.abs(s.driftX || 0), Math.abs(s.driftY || 0)) * dr.amp; if (!(by[s.name] >= v)) by[s.name] = { v, z: s.z }; });
    Object.entries(R.cases || {}).forEach(([k, c]) => { if (c.caseType === 'LinearStatic' || c.caseType === 'ResponseSpectrum') take(c.stories); });
    Object.keys(R.combos || {}).forEach(k => ['max', 'min'].forEach(sd => { try { take(T.comboStories(R, k, sd)); } catch (e) { /* combination without stories */ } }));
    const list = Object.entries(by).map(([story, o]) => ({ story, z: o.z, d: o.v })), worst = list.reduce((a, b) => (b.d > a.d ? b : a), { d: 0 });
    return { lim: dr.lim, list, worst, ok: worst.d <= dr.lim };
  };

  // a resized copy of an RC section for the given members (name K<b>x<h> / B<b>x<h>, unique)
  const resize = (m, fids, s, b, hh, grown) => {
    const base = (s.name.match(/^[A-Za-z]+/) || ['S'])[0], copy = OS.clone(s); copy.b = b; copy.h = hh; delete copy.designed; if (grown) copy.optGrown = true;
    let name = `${base}${b}x${hh}`, k = 1; while (m.frameSections.some(x => x.name === name && (x.b !== b || x.h !== hh || x.dia !== copy.dia || x.nbB !== copy.nbB || x.nbH !== copy.nbH))) name = `${base}${b}x${hh}-${++k}`;
    copy.name = name; if (!m.frameSections.some(x => x.name === name)) m.frameSections.push(copy);
    fids.forEach(id => { const f = m.frames.find(x => x.id === id); if (f) f.sec = name; });
    return name;
  };
  O.rcLimits = (kind, b, h) => kind === 'Column' ? Math.min(b, h) >= 300 && Math.min(b, h) / Math.max(b, h) >= 0.4 : b >= Math.min(0.3 * h, 250) && h >= 300;

  // one sizing pass after a design: returns the list of changes
  O.size = (m, run, drift, opt) => {
    const changes = [], DS = OS.Design, groups = new Map(), N = id => m.nodes.find(n => n.id === id);
    run.items.forEach(it => { const f = m.frames.find(x => x.id === it.fid); if (!f) return; const k = f.sec + '|' + it.kind; if (!groups.has(k)) groups.set(k, { sec: f.sec, kind: it.kind, mat: it.mat, items: [] }); groups.get(k).items.push(it); });
    const over = new Set(drift.ok ? [] : drift.list.filter(q => q.d > drift.lim).map(q => q.z));
    const inOver = (it) => { const f = m.frames.find(x => x.id === it.fid), a = N(f.i), b = N(f.j), zt = Math.max(a.z, b.z); return [...over].some(z => Math.abs(zt - z) < 0.01); };   // columns below the floor, beams on it
    groups.forEach(g => {
      const s = m.frameSections.find(x => x.name === g.sec); if (!s) return; const fids = g.items.map(i => i.fid);
      const fail = g.items.some(i => i.res.fail), stiff = opt.drift && g.items.some(inOver), maxR = Math.max(0, ...g.items.map(i => i.ratio || 0));
      if (s.shape === 'RectRC') {
        const b = +s.b, h = +s.h;
        if (fail || stiff) { const nb = g.kind === 'Column' ? b + STEP : b, nh = h + STEP; changes.push({ sec: s.name, to: resize(m, fids, s, nb, nh, true), why: fail ? 'no design solution' : 'story drift', n: fids.length }); return; }
        if (opt.downsize && !s.optGrown && drift.worst.d <= 0.8 * drift.lim && maxR > 0 && maxR < (opt.low || 0.5)) {
          const nb = g.kind === 'Column' ? b - STEP : b, nh = h - STEP;
          if (O.rcLimits(g.kind, nb, nh)) changes.push({ sec: s.name, to: resize(m, fids, s, nb, nh, false), why: `low D/C ${maxR.toFixed(2)}`, n: fids.length });
        }
      } else if (DS.steelGeo(s) && stiff) {
        const g0 = DS.steelGeo(s), need = 1.3 * g0.Ix; if (+s.minIx >= need) return;
        const copy = OS.clone(s); copy.minIx = need; copy.name = s.name + '*'; let k = 1; while (m.frameSections.some(x => x.name === copy.name)) copy.name = s.name + '*' + (++k);
        m.frameSections.push(copy); fids.forEach(id => { const f = m.frames.find(x => x.id === id); if (f) f.sec = copy.name; });
        changes.push({ sec: s.name, to: copy.name, why: `story drift: next design needs Ix ≥ ${(need / 1e6).toFixed(0)}×10⁶ mm⁴`, n: fids.length });
      }
    });
    return changes;
  };

  O.cost = (m, price) => {
    const q = OS.Qty ? OS.Qty.summary(m).tot : {}, rb = (q.long || 0) + (q.ties || 0) + (q.shell || 0), p = price || {};
    const c = (+p.conc || 0) * (q.conc || 0) + (+p.rebar || 0) * rb + (+p.steel || 0) * (q.steel || 0) + (+p.form || 0) * (q.form || 0);
    return { conc: q.conc || 0, rebar: rb, steel: q.steel || 0, form: q.form || 0, cost: c };
  };

  // the loop; analyze(m) → Promise<results>; onStep(row) after each iteration
  O.run = async (m, analyze, opt, onStep) => {
    opt = Object.assign({ maxIter: 6, resize: true, drift: true, downsize: false, low: 0.5, ad: {}, price: {} }, opt);
    const hist = []; let R = null;
    for (let it = 1; it <= opt.maxIter; it++) {
      if (opt.stop && opt.stop()) break;
      R = await analyze(m, it); if (!R || !R.cases) throw new Error('analysis returned no results');
      if (OS.App) OS.App.R = R;
      const drift = O.drift(m, R), run = OS.AutoDesign.run(R, opt.ad), fail = run.items.filter(i => i.res.fail).length;
      const maxR = Math.max(0, ...run.items.map(i => i.ratio || 0));
      const ap = OS.AutoDesign.apply(run, { rc: 'keep', steel: 'keep', steelModel: 'keep' });
      const ch = opt.resize ? O.size(m, run, Object.assign({}, drift), opt) : [];
      const row = Object.assign({ it, members: run.items.length, changed: ap.nChanged, fail, maxR, drift: drift.worst.d, lim: drift.lim, driftStory: drift.worst.story || '', resized: ch }, O.cost(m, opt.price));
      hist.push(row); onStep && onStep(row, hist);
      const done = ap.nChanged === 0 && !ch.length && !fail && (!opt.drift || drift.ok);
      if (done) { row.converged = true; break; }
    }
    return { hist, converged: !!(hist.length && hist[hist.length - 1].converged), R };
  };

  // ---------- in the desktop program: run the linear cases with the local OpenSees ----------
  O.linearCases = (m) => m.cases.filter(c => ['LinearStatic', 'Modal', 'ResponseSpectrum'].includes(c.type)).map(c => c.name);
  O.analyzeLocal = async (m) => {
    const api = async (p, b) => { const r = await fetch(p, b ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) } : undefined); if (!r.ok) throw new Error(p + ': HTTP ' + r.status); return r; };
    const res = OS.makePython(m), names = O.linearCases(m);
    const j = await (await api('/api/run', { name: (m.name || 'model') + '_optimize', script: res.py, args: ['--cases=' + names.join(','), '--no-tests'] })).json();
    for (;;) { await new Promise(r => setTimeout(r, 500)); const s = await (await api(`/api/status?id=${j.id}&since=0&ssince=0`)).json(); if (s.state !== 'running') break; }
    const txt = await (await api('/api/result?id=' + j.id)).text(); return OS.parseResults ? OS.parseResults(txt) : JSON.parse(txt);
  };

  O.dialog = () => {
    const App = OS.App, h = OS.h, D = OS.Dlg, m = App.M;
    if (!(OS.Local && OS.Local.ok)) return D.open('Optimize Design', h('div', { class: 'note' }, 'The design–analysis iterations run OpenSees on this computer, so they need the desktop program (OpenSees Studio started from studio_app.py or the .exe). In the browser: run the analysis, use Design › Auto-Design, apply, run again and repeat until nothing changes.'));
    const lc = O.linearCases(m); if (!lc.length) return OS.say('No linear static / modal / response-spectrum load case to run.');
    const sy0 = OS.ComboGen && (m.settings || {}).seismic ? OS.ComboGen.system(m.settings.seismic.system) : null, r0 = (sy0 && sy0[7]) || {};
    const o = { maxIter: 6, resize: 'yes', drift: 'yes', downsize: 'no', low: 0.5, group: 'story', pConc: 0, pRebar: 0, pSteel: 0, pForm: 0 }, yn = ['yes', 'no'];
    const prog = h('div'), tb = h('table', { class: 't', style: { fontSize: '12px' } }); let stop = false, running = false;
    const head = () => { tb.innerHTML = ''; tb.append(h('tr', {}, ...['Iteration', 'Members changed', 'Without solution', 'Max D/C', 'Max design drift (story)', 'Sections resized', 'Concrete (m³)', 'Rebar (t)', 'Steel (t)', 'Cost'].map(t => h('th', {}, t)))); };
    const go = async () => {
      if (running) return; running = true; stop = false; head(); App.snapshot && App.snapshot();
      prog.textContent = 'Iteration 1: analysis …';
      try {
        const out = await O.run(m, async (mm, it) => { prog.textContent = `Iteration ${it}: analysis (${lc.join(', ')}) …`; const R = await O.analyzeLocal(mm); prog.textContent = `Iteration ${it}: design …`; return R; },
          { maxIter: +o.maxIter, resize: o.resize === 'yes', drift: o.drift === 'yes', downsize: o.downsize === 'yes', low: +o.low, ad: { group: o.group, rc: r0.rc || 'SMF', steel: r0.steel || 'SMF', scwb: true }, price: { conc: +o.pConc, rebar: +o.pRebar, steel: +o.pSteel, form: +o.pForm }, stop: () => stop },
          (row) => tb.append(h('tr', { style: { background: row.converged ? '#e6f4ea' : '' } }, ...[row.it, row.changed, row.fail, row.maxR.toFixed(3), `${row.drift.toFixed(4)} / ${row.lim} (${row.driftStory})`, row.resized.map(c => `${c.sec} → ${c.to} (${c.why})`).join('; ') || '—',
            row.conc.toFixed(1), (row.rebar / 1000).toFixed(2), (row.steel / 1000).toFixed(2), row.cost ? Math.round(row.cost).toLocaleString() : ''].map(v => h('td', { style: { whiteSpace: 'normal' } }, String(v))))));
        App.loadResults(out.R, true); App.refreshAll && App.refreshAll();
        prog.innerHTML = ''; prog.append(h('div', { class: out.converged ? 'okbox' : 'note' }, out.converged ? `Converged after ${out.hist.length} iteration(s): no member changes, all members pass${o.drift === 'yes' ? ', drift within the limit' : ''}. The results shown are those of the last analysis.` : `Stopped after ${out.hist.length} iteration(s) without convergence — see the last row; run again or change the options. Undo (Ctrl+Z) restores the model as it was before.`));
      } catch (e) { prog.textContent = 'Stopped: ' + e.message; }
      running = false;
    };
    D.open('Optimize Design (design – analysis iterations)', h('div', {},
      D.form(o, [['maxIter', 'Maximum iterations', 'number'], ['group', 'One design per', 'select', ['story', 'section', 'member']], ['resize', 'Resize RC members without a design / stiffen for drift', 'select', yn], ['drift', 'Story drift must be within the limit (Analysis Options: Cd, Ie, Δa/h)', 'select', yn],
        ['downsize', 'Reduce RC members with a low D/C', 'select', yn], ['low', 'Low D/C threshold', 'number'], ['pConc', 'Price: concrete per m³ (0 = no cost)', 'number'], ['pRebar', 'Price: reinforcement per kg', 'number'], ['pSteel', 'Price: structural steel per kg', 'number'], ['pForm', 'Price: formwork per m²', 'number']]),
      h('div', { class: 'small muted' }, `Linear cases analysed each iteration: ${lc.join(', ')}. Design rules from Define › Seismic Design Data (${sy0 ? sy0[1] : 'special moment frames by default'}). Steel sizes are the lightest profiles of the section database that pass; RC sizes change in 50 mm steps within ACI 318-19 §18.6.2.1 / §18.7.2.1. Nonlinear drift targets are not part of the loop — check them with a pushover / time history afterwards.`),
      prog, h('div', { style: { maxHeight: '40vh', overflow: 'auto' } }, tb)),
      [h('button', { class: 'btn', onclick: () => { stop = true; } }, 'Stop after this iteration'), h('button', { class: 'btn', onclick: () => D.close() }, 'Close'), h('button', { class: 'btn pri', onclick: go }, 'Start')], '980px');
  };
})(typeof window !== 'undefined' ? window : globalThis);
