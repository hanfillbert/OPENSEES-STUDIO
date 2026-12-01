/* OpenSees Studio — local app mode: when the GUI is served by studio_app.py (or the .exe), Run executes OpenSeesPy
   directly on this computer and shows live progress (overall, per case, per step), the runner log, ETA and cancel. */
(function (G) {
  const OS = G.OS, h = OS.h, $ = OS.$;
  const A = () => OS.App, M = () => OS.App.M;
  const btn = (t, fn, cls) => h('button', { class: 'btn ' + (cls || ''), onclick: fn }, t);
  const L = OS.Local = { ok: false, info: null };
  const api = async (path, body) => { const r = await fetch(path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}); if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || r.status); return r.json(); };
  const fmtT = s => s < 60 ? s.toFixed(0) + ' s' : s < 3600 ? Math.floor(s / 60) + ' m ' + Math.round(s % 60) + ' s' : Math.floor(s / 3600) + ' j ' + Math.round(s % 3600 / 60) + ' m';

  L.detect = async () => {
    if (L._det) return L._det; L._det = (async () => {
    if (!/^https?:$/.test(location.protocol) || !/^(127\.0\.0\.1|localhost)$/.test(location.hostname)) return false;
    try { L.info = await api('/api/ping'); L.ok = L.info.app === 'opensees-studio'; } catch (e) { L.ok = false; }
    const tb = $('#titlebar');
    if (L.ok && tb && !$('#localBadge')) {
      const os_ = L.info.opensees || {};
      tb.insertBefore(h('div', { id: 'localBadge', class: 'small', style: { opacity: 0.9, marginRight: '8px' }, title: 'Folder kerja: ' + L.info.home }, os_.ok ? `● Local OpenSees ${os_.version}` : '● OpenSeesPy not installed'), $('#modeSwitch'));
    }
    return L.ok; })(); return L._det;
  };

  L.bar = (frac, color) => h('div', { style: { height: '14px', background: '#e3e8ef', borderRadius: '7px', overflow: 'hidden' } },
    h('div', { style: { width: (Math.max(0, Math.min(1, frac)) * 100).toFixed(1) + '%', height: '100%', background: color || '#1663c7', transition: 'width .25s' } }));

  L.run = async (args = []) => {
    const m = M(); let res;
    try { res = OS.makePython(m); } catch (e) { return OS.say('Could not build the analysis model: ' + e.message); }
    if (!(L.info.opensees || {}).ok) OS.say('OpenSeesPy was not found on this computer (' + ((L.info.opensees || {}).error || '') + '). Install it with: pip install openseespy — or use the .exe build that bundles it.');
    // job plan: IDA cases with parallel > 1 are split over several processes (--part=k/N), everything else in one process
    const run = res.a.cases.filter(c => !(c.run === false || c.run === 'tidak'));
    const par = run.filter(c => c.type === 'IDA' && (+c.parallel || 1) > 1), rest = run.filter(c => !par.includes(c));
    const specs = [];
    if (rest.length || !par.length) specs.push({ label: 'Main analysis', args: par.length ? args.concat(['--cases=' + rest.map(c => c.name).join(',')]) : args });
    par.forEach(c => { const N = Math.max(1, Math.min(32, +c.parallel)); for (let k = 0; k < N; k++) specs.push({ label: `${c.name} · part ${k + 1}/${N}`, ida: c.name, args: ['--cases=' + c.name, `--part=${k}/${N}`, '--no-tests'] }); });
    if (specs.length && !rest.length && par.length) specs[0].args = specs[0].args.filter(a => a !== '--no-tests'); // first part also runs the material tests
    let jobs; try { jobs = await Promise.all(specs.map(sp => api('/api/run', { name: (m.name || 'model') + (sp.ida ? '_' + sp.label.replace(/\W+/g, '_') : ''), script: res.py, args: sp.args }))); } catch (e) { return OS.say('Could not start: ' + e.message); }
    jobs.forEach((j, i) => Object.assign(j, specs[i], { since: 0, log: [], last: null }));
    const D = OS.Dlg, hist = [];
    const head = h('div'), bars = h('div', { style: { maxHeight: '220px', overflow: 'auto' } }), logBox = h('pre', { style: { height: '200px', overflow: 'auto', background: '#0f1722', color: '#cfe1ff', fontSize: '11px', padding: '8px', borderRadius: '4px', margin: '8px 0 0' } });
    const foot = h('div', { class: 'btns' });
    const draw = () => {
      const S = jobs.map(j => j.last || { state: 'running', progress: {}, elapsed: 0 });
      const tots = S.map(s => s.state === 'done' ? 1 : ((s.progress || {}).total || 0)), tot = tots.reduce((a, b) => a + b, 0) / tots.length, el = Math.max(...S.map(s => s.elapsed || 0));
      const state = S.some(s => s.state === 'running') ? 'running' : S.every(s => s.state === 'done') ? 'done' : S.some(s => s.state === 'cancelled') ? 'cancelled' : 'failed';
      hist.push([el, tot]); if (hist.length > 40) hist.shift();
      const [t0, f0] = hist[0], rate = (tot - f0) / Math.max(1e-6, el - t0), eta = rate > 0 && tot < 1 ? (1 - tot) / rate : null;
      head.innerHTML = ''; head.append(h('div', { style: { display: 'flex', justifyContent: 'space-between', marginBottom: '4px' } },
        h('b', {}, { running: `Running OpenSees… (${jobs.length} processes)`, done: 'Finished ✓', failed: 'Failed ✕', cancelled: 'Cancelled' }[state]),
        h('span', { class: 'small muted' }, `${fmtT(el)} elapsed${eta != null ? ' · remaining ≈ ' + fmtT(eta) : ''}`)),
        h('div', { class: 'small' }, `Total ${(tot * 100).toFixed(1)} %`), L.bar(tot, state === 'failed' ? '#c92a2a' : state === 'done' ? '#2b8a3e' : '#1663c7'));
      bars.innerHTML = '';
      jobs.forEach((j, i) => { const s = S[i], p = s.progress || {};
        bars.append(h('div', { class: 'small', style: { marginTop: '7px' } }, `${j.label}: ${p.case || '—'}${p.n ? ` · langkah ${p.step}/${p.n}` : ''}${jobs.length === 1 ? ` · case ${Math.min((p.ci || 0) + 1, p.nc || 1)}/${p.nc || '?'}` : ''} ${s.state !== 'running' ? '· ' + s.state : ''}`),
          L.bar(jobs.length === 1 ? (p.case_frac || 0) : tots[i], s.state === 'failed' ? '#c92a2a' : '#0c8599')); });
      const lg = jobs[0].log.slice(-300).concat(jobs.slice(1).map(j => j.log.length ? `[${j.label}] ${j.log[j.log.length - 1]}` : '').filter(Boolean));
      logBox.textContent = lg.join('\n'); logBox.scrollTop = 1e9;
      return state;
    };
    const merge = async () => {
      const R = await Promise.all(jobs.map(j => j.last.state === 'done' ? fetch('/api/result?id=' + j.id).then(r => r.json()) : null));
      const ok = R.filter(Boolean); if (!ok.length) throw new Error('no results');
      const base = R[0] || ok[0];
      par.forEach(c => { const parts = R.filter((r, i) => r && jobs[i].ida === c.name && r.cases[c.name]).map(r => r.cases[c.name]); if (parts.length) base.cases[c.name] = OS.Perf.mergeIda(parts); });
      if (jobs.length > 1) base.log = jobs.flatMap(j => [`==== ${j.label} ====`].concat(j.log));
      return base;
    };
    const finish = async (state) => {
      foot.innerHTML = '';
      foot.append(btn('Open results folder', () => api('/api/open-folder', { path: jobs[0].last.dir }).catch(() => {})));
      if (state === 'done' || jobs.some(j => j.last.state === 'done')) {
        try { const r = await merge(); A().loadResults(r); A().setMode('post'); A().toast('Results loaded', 2500); } catch (e) { OS.say('Could not read results: ' + e.message); }
      }
      foot.append(btn('Close', () => D.close(), 'pri'));
    };
    foot.append(btn('Cancel run', async () => { await Promise.all(jobs.map(j => api('/api/cancel?id=' + j.id, {}))); }), btn('Hide (keep running)', () => D.close()));
    D.open('Analisis OpenSees — ' + (m.name || 'model'), h('div', {}, head, bars, logBox, h('div', { class: 'small muted' }, 'Folder kerja: ' + jobs[0].dir)), [foot], '780px');
    const poll = async () => {
      await Promise.all(jobs.map(async j => { if (j.last && j.last.state !== 'running') return; try { const s = await api(`/api/status?id=${j.id}&since=${j.since}`); j.log.push(...(s.log || [])); j.since = s.nlog; j.last = s; } catch (e) { /* retry */ } }));
      const state = jobs.every(j => j.last) ? draw() : 'running';
      if (state === 'running') return setTimeout(poll, 450);
      if (document.body.contains(head)) finish(state); else { try { const r = await merge(); A().loadResults(r); A().toast('Analysis finished — results loaded', 4000); } catch (e) { /* ignore */ } }
    };
    poll();
  };

  L.runDialog = () => {
    const m = M(); let res; try { res = OS.makePython(m); } catch (e) { return OS.say('Could not build the model: ' + e.message); }
    const cases = res.a.cases.filter(c => !(c.run === false || c.run === 'tidak'));
    const o = { tests: true };
    OS.Dlg.open('Run Analysis (local OpenSees)', h('div', {},
      h('div', { class: 'okbox' }, `Model: ${res.a.stats.nodes} nodes, ${res.a.stats.elements} elements, mass ${res.a.totalMass.toFixed(1)} t. Cases: ${cases.map(c => c.name).join(', ') || '(none)'}`),
      res.a.warnings.length ? h('div', { class: 'note' }, res.a.warnings.map(w => h('div', {}, '⚠ ' + w))) : '',
      OS.Dlg.form(o, [['tests', 'Test materials & sections with OpenSees (for the dialog overlays)', 'check']]),
      h('div', { class: 'small muted' }, `OpenSees: ${(L.info.opensees || {}).ok ? L.info.opensees.version : 'not found'} · CPU ${L.info.cpu || '?'} · working folder ${L.info.home}`)),
      [btn('Choose cases…', () => OS.Dlg.runCases()), btn('Export .py saja', () => OS.Dlg.exportPy()), btn('Run', () => { OS.Dlg.close(); L.run(o.tests ? [] : ['--no-tests']); }, 'pri')], '640px');
  };

  // Run → local execution when available, otherwise the export dialog
  const hook = () => {
    const D = OS.Dlg; if (!D || D.exportPy) return;
    D.exportPy = D.runDialog; D.runDialog = () => (L.ok ? L.runDialog() : D.exportPy());
  };
  G.addEventListener && G.addEventListener('DOMContentLoaded', () => { hook(); setTimeout(() => L.detect(), 50); });
  hook();
})(typeof window !== 'undefined' ? window : globalThis);
