/* OpenSees Studio — local app mode: when the GUI is served by studio_app.py (or the .exe), Run executes OpenSeesPy
   directly on this computer and shows live progress (overall, per case, per step), the runner log, ETA and cancel. */
(function (G) {
  const OS = G.OS, h = OS.h, $ = OS.$;
  const A = () => OS.App, M = () => OS.App.M;
  const btn = (t, fn, cls) => h('button', { class: 'btn ' + (cls || ''), onclick: fn }, t);
  const L = OS.Local = { ok: false, info: null };
  // per-computer settings (parallel processes, math threads) — localStorage, not the model
  // Auto: half the logical processors (≈ physical cores — FE solvers gain little from hyper-threading), at most one process per 2 GB of RAM
  OS.autoParallel = () => { const cpu = +(L.info && L.info.cpu) || 4, ram = +(L.info && L.info.ram) || 0; return Math.max(1, Math.min(Math.ceil(cpu / 2), ram ? Math.floor(ram / 2) : 99)); };
  // results JSON: tolerant of NaN / Infinity written by older runners (→ null), with a clear message when a file cannot be read
  OS.parseResults = (txt) => { try { return JSON.parse(txt); } catch (e) { try { return JSON.parse(txt.replace(/\bNaN\b|-?\bInfinity\b/g, 'null')); } catch (e2) { throw new Error(`results file (${(txt.length / 1e6).toFixed(1)} MB) is not readable: ${e2.message}`); } } };
  // File › Open Run Results: every run (all its parallel processes) found in the working folder, merged on load
  L.openRuns = async () => {
    let lst; try { lst = await api('/api/runs'); } catch (e) { return OS.say('Only available in the desktop app (local OpenSees server).'); }
    const D = OS.Dlg, tb = h('table', { class: 't', style: { fontSize: '12px' } }, h('tr', {}, ...['Run', 'Model', 'Processes', 'Cases / files', ''].map(x => h('th', {}, x))));
    (lst.runs || []).forEach(rn => {
      const det = h('details', {}, h('summary', { class: 'small' }, rn.jobs.map(j => `${j.state}${j.rc ? ' (rc ' + j.rc + ')' : ''}`).join(' · ')),
        ...rn.jobs.map(j => h('div', { class: 'small' }, h('b', {}, j.dir), ' — ', j.files.map(f => `${f.name} (${(f.size / 1e6).toFixed(1)} MB)`).join(', ') || 'no results file', j.log_tail && j.log_tail.length ? h('pre', { class: 'rblog', style: { maxHeight: '120px' } }, j.log_tail.join('\n')) : null)));
      tb.append(h('tr', {}, h('td', {}, new Date(rn.time * 1000).toLocaleString()), h('td', {}, rn.name), h('td', {}, det), h('td', {}, String(rn.jobs.reduce((a, j) => a + j.files.length, 0)) + ' file(s)'),
        h('td', {}, h('button', { class: 'btn pri', onclick: async () => { try { const t = await (await fetch('/api/run-results?group=' + encodeURIComponent(rn.group))).text(); const r = OS.parseResults(t); D.close(); A().loadResults(r); } catch (e) { OS.say('Could not load: ' + e.message); } } }, 'Load'))));
    });
    D._commitOnX = true;
    D.open('Open Run Results — working folder', h('div', {}, h('div', { class: 'small muted' }, 'All processes of one run are merged (main analysis + parallel nonlinear cases). Expand a row to see the state, the result files and the end of the log of each process.'), h('div', { style: { maxHeight: '60vh', overflow: 'auto' } }, tb)), null, 'min(1100px,97vw)');
  };
  OS.pcSettings = (set) => { const k = 'oss-pc-settings'; try { if (set) localStorage.setItem(k, JSON.stringify(set)); return Object.assign({ parallel: 'Auto', threads: 'Auto' }, JSON.parse(localStorage.getItem(k) || '{}')); } catch (e) { return set || { parallel: 'Auto', threads: 'Auto' }; } };
  const api = async (path, body) => { const r = await fetch(path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}); if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || r.status); return r.json(); };
  const fmtT = s => s < 60 ? s.toFixed(0) + ' s' : s < 3600 ? Math.floor(s / 60) + ' m ' + Math.round(s % 60) + ' s' : Math.floor(s / 3600) + ' h ' + Math.round(s % 3600 / 60) + ' m';

  L.detect = async () => {
    if (L._det) return L._det; L._det = (async () => {
    if (!/^https?:$/.test(location.protocol) || !/^(127\.0\.0\.1|localhost)$/.test(location.hostname)) return false;
    try { L.info = await api('/api/ping'); L.ok = L.info.app === 'opensees-studio'; } catch (e) { L.ok = false; }
    const tb = $('#titlebar');
    if (L.ok && tb && !$('#localBadge')) {
      const os_ = L.info.opensees || {};
      tb.insertBefore(h('div', { id: 'localBadge', class: 'small', style: { opacity: 0.9, marginRight: '8px' }, title: 'Working folder: ' + L.info.home }, os_.ok ? `● Local OpenSees ${os_.version}` : '● OpenSeesPy not installed'), $('#modeSwitch'));
    }
    return L.ok; })(); return L._det;
  };

  L.bar = (frac, color) => h('div', { style: { height: '14px', background: '#e3e8ef', borderRadius: '7px', overflow: 'hidden' } },
    h('div', { style: { width: (Math.max(0, Math.min(1, frac)) * 100).toFixed(1) + '%', height: '100%', background: color || '#1663c7', transition: 'width .25s' } }));

  L.run = async (args = [], resume = null) => {
    const m = M(); let res;
    try { res = OS.makePython(m); } catch (e) { return OS.say('Could not build the analysis model: ' + e.message); }
    if (!(L.info.opensees || {}).ok) OS.say('OpenSeesPy was not found on this computer (' + ((L.info.opensees || {}).error || '') + '). Install it with: pip install openseespy — or use the .exe build that bundles it.');
    // job plan: IDA cases with parallel > 1 are split over several processes (--part=k/N), everything else in one process
    const run = res.a.cases.filter(c => !(c.run === false || c.run === 'tidak'));
    const par = run.filter(c => c.type === 'IDA' && (+c.parallel || 1) > 1), rest = run.filter(c => !par.includes(c));
    const specs = [];
    // parallel processes (Analysis Options): heavy nonlinear cases (pushover, time history, IDA) run in their own processes
    // at the same time; each one recomputes its preceding case (e.g. gravity). Linear / modal / RS cases + combinations
    // stay in the main process. Auto = 75 % of the logical processors.
    const S_ = OS.pcSettings(), cpu = +L.info.cpu || 4, nPar = S_.parallel && S_.parallel !== 'Auto' ? Math.max(1, +S_.parallel) : OS.autoParallel();
    const threads = S_.threads && S_.threads !== 'Auto' ? Math.max(1, +S_.threads) : null;
    const heavy = rest.filter(c => ['TimeHistory', 'Pushover', 'IDA'].includes(c.type)), light = rest.filter(c => !heavy.includes(c));
    if (nPar > 1 && heavy.length > 1 || (nPar > 1 && heavy.length === 1 && light.length)) {
      const nG = Math.max(1, Math.min(heavy.length, nPar - (light.length ? 1 : 0))), cost = c => c.type === 'TimeHistory' ? (+c.steps || 2000) * 2 : c.type === 'IDA' ? 1e5 : (+c.steps || 200);
      const groups = Array.from({ length: nG }, () => ({ cs: [], w: 0 }));
      heavy.slice().sort((a, b) => cost(b) - cost(a)).forEach(c => { const g = groups.reduce((a, b) => (b.w < a.w ? b : a)); g.cs.push(c); g.w += cost(c); });
      if (light.length) specs.push({ label: 'Main analysis (linear / modal)', args: ['--cases=' + light.map(c => c.name).join(',')] });
      groups.forEach((g, k) => specs.push({ label: g.cs.map(c => c.name).join(' + '), cases: g.cs.map(c => c.name), args: ['--cases=' + g.cs.map(c => c.name).join(','), ...(k === 0 && !light.length ? [] : ['--no-tests'])] }));
    } else if (rest.length || !par.length) specs.push({ label: 'Main analysis', args: par.length ? args.concat(['--cases=' + rest.map(c => c.name).join(',')]) : args });
    par.forEach(c => { const N = Math.max(1, Math.min(32, +c.parallel)); for (let k = 0; k < N; k++) specs.push({ label: `${c.name} · part ${k + 1}/${N}`, ida: c.name, args: ['--cases=' + c.name, `--part=${k}/${N}`, '--no-tests'] }); });
    if (specs.length && !rest.length && par.length) specs[0].args = specs[0].args.filter(a => a !== '--no-tests'); // first part also runs the material tests
    const group = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14) + '_' + Math.random().toString(36).slice(2, 6);
    let jobs; try { jobs = await Promise.all(specs.map(sp => api('/api/run', { name: (m.name || 'model') + (sp.ida || sp.cases ? '_' + sp.label.replace(/\W+/g, '_').slice(0, 40) : ''), script: res.py, args: sp.args, threads, group }))); } catch (e) { return OS.say('Could not start: ' + e.message); }
    jobs.forEach((j, i) => Object.assign(j, specs[i], { since: 0, log: [], last: null }));
    const D = OS.Dlg, hist = [], caseOf = {}; res.a.cases.forEach(c => { caseOf[c.name] = c; });
    // ---- run bar pinned under the toolbar: the progress bar always stays visible, the details fold away ----
    const rb = $('#runbar'); rb.innerHTML = ''; rb.classList.add('show');
    const st = { open: L.detailsOpen !== false, live: {}, lim: {} };
    const title = h('b'), pct = h('span', { class: 'rbpct' }), time = h('span', { class: 'small muted' }), barWrap = h('div', { class: 'rbbar' }), bar = h('div');
    barWrap.append(bar);
    const togg = btn('', () => { st.open = !st.open; L.detailsOpen = st.open; details.style.display = st.open ? '' : 'none'; togg.textContent = st.open ? 'Hide details ▴' : 'Show details ▾'; drawLive(); });
    togg.textContent = st.open ? 'Hide details ▴' : 'Show details ▾';
    const foot = h('span', { class: 'rbbtns' });
    const bars = h('div', { style: { maxHeight: '120px', overflow: 'auto' } }), logBox = h('pre', { class: 'rblog' });
    const liveCv = h('canvas', { class: 'rblive' }), liveSel = h('select', { class: 'small', onchange: () => { st.pick = liveSel.value; drawLive(); } });
    const liveWhat = h('select', { class: 'small', onchange: () => { st.what = liveWhat.value; drawLive(); } }, h('option', { value: 'resp' }, 'Response'), h('option', { value: 'conv' }, 'Convergence (iterations per step)'));
    const details = h('div', { class: 'rbdet', style: { display: st.open ? '' : 'none' } },
      h('div', { class: 'rbleft' }, bars, logBox, h('div', { class: 'small muted' }, 'Working folder: ' + jobs[0].dir)),
      h('div', { class: 'rbright' }, h('div', { class: 'small', style: { display: 'flex', gap: '6px', alignItems: 'center' } }, h('b', {}, 'Live'), liveSel, liveWhat), liveCv));
    rb.append(h('div', { class: 'rbtop' }, title, pct, time, h('span', { style: { flex: 1 } }), togg, foot), barWrap, details);
    // live chart: axes grow to the largest value reached so far (never shrink); the dashed line marks the current step
    const drawLive = () => {
      if (!st.open) return; const keys = Object.keys(st.live); if (!keys.length) return;
      if (liveSel.options.length !== keys.length) { liveSel.innerHTML = ''; keys.forEach(k => liveSel.append(h('option', { value: k }, k))); }
      const key = st.pick && st.live[st.pick] ? st.pick : st.cur || keys[keys.length - 1]; liveSel.value = key;
      const P = st.live[key], c = caseOf[key] || {}, th = /TimeHistory|IDA/.test(c.type || ''), di = (c.dir || 'X') === 'Y' ? 1 : 0;
      if (st.what === 'conv') { // iterations per step: green = Newton, orange = other algorithm / substeps, red = not converged
        const dpr = G.devicePixelRatio || 1, W = liveCv.clientWidth || 420, H = liveCv.clientHeight || 170; liveCv.width = W * dpr; liveCv.height = H * dpr;
        const g = liveCv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
        const its = P.map(p => p.it || 0), mx = Math.max(5, ...its), L0 = 34, B0 = H - 22, T0 = 14, n = P.length, kmax = Math.max(n, P.length ? P[P.length - 1].k : 1);
        g.strokeStyle = '#e3e8ef'; g.fillStyle = '#5d6b7c'; g.font = '10px Segoe UI, sans-serif'; g.textAlign = 'right';
        for (let k = 0; k <= 4; k++) { const v = mx * k / 4, y = B0 - (B0 - T0) * k / 4; g.beginPath(); g.moveTo(L0, y); g.lineTo(W - 6, y); g.stroke(); g.fillText(v.toFixed(0), L0 - 4, y + 3); }
        P.forEach(p => { const x = L0 + (p.k / kmax) * (W - L0 - 8), y = B0 - (p.it || 0) / mx * (B0 - T0); g.fillStyle = p.hw < 0 ? '#c92a2a' : p.hw > 0 ? '#e67700' : '#2b8a3e'; g.fillRect(x - 1, y - 1, 3, 3); });
        const nO = P.filter(p => !p.hw).length, nA = P.filter(p => p.hw > 0).length, nB = P.filter(p => p.hw < 0).length;
        g.textAlign = 'left'; g.fillStyle = '#3a4757'; g.fillText(`iterations per step · ● Newton ${nO}  ● other / substeps ${nA}  ● not converged ${nB}`, L0 + 4, 11);
        g.textAlign = 'center'; g.fillText('analysis step', (L0 + W) / 2, H - 4); return;
      }
      const pts = P.map(p => th ? [p.x, di ? p.uy : p.ux] : [di ? p.uy : p.ux, di ? p.vy : p.vx]);
      const lim = st.lim[key] = st.lim[key] || { x0: 0, x1: 1e-9, y0: 0, y1: 1e-9 };
      pts.forEach(([x, y]) => { lim.x0 = Math.min(lim.x0, x); lim.x1 = Math.max(lim.x1, x); lim.y0 = Math.min(lim.y0, y); lim.y1 = Math.max(lim.y1, y); });
      const dpr = G.devicePixelRatio || 1, W = liveCv.clientWidth || 420, H = liveCv.clientHeight || 170; liveCv.width = W * dpr; liveCv.height = H * dpr;
      const g = liveCv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
      const L0 = 52, R0 = 10, T0 = 8, B0 = 26, sx = (lim.x1 - lim.x0) || 1, sy = (lim.y1 - lim.y0) || 1;
      const X = v => L0 + (v - lim.x0) / sx * (W - L0 - R0), Y = v => T0 + (1 - (v - lim.y0) / sy) * (H - T0 - B0);
      g.strokeStyle = '#e3e8ef'; g.fillStyle = '#5d6b7c'; g.font = '10px Segoe UI, sans-serif';
      for (let k = 0; k <= 4; k++) { const yv = lim.y0 + sy * k / 4, xv = lim.x0 + sx * k / 4; g.beginPath(); g.moveTo(L0, Y(yv)); g.lineTo(W - R0, Y(yv)); g.moveTo(X(xv), T0); g.lineTo(X(xv), H - B0); g.stroke(); g.textAlign = 'right'; g.fillText(OS.fmt(yv), L0 - 4, Y(yv) + 3); g.textAlign = 'center'; g.fillText(OS.fmt(xv), X(xv), H - B0 + 12); }
      g.strokeStyle = '#8795a8'; g.beginPath(); g.moveTo(L0, Y(0)); g.lineTo(W - R0, Y(0)); g.moveTo(X(0), T0); g.lineTo(X(0), H - B0); g.stroke();
      g.fillStyle = '#3a4757'; g.textAlign = 'center'; g.fillText(th ? 'time (s)  →  roof displacement ' + (di ? 'Y' : 'X') + ' (m)' : 'roof displacement (m)  →  base shear (kN)', (L0 + W) / 2, H - 3);
      g.strokeStyle = '#1663c7'; g.lineWidth = 1.5; g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y))); g.stroke();
      const last = pts[pts.length - 1];
      if (last) { g.strokeStyle = '#c92a2a'; g.setLineDash([4, 3]); g.beginPath(); g.moveTo(X(last[0]), T0); g.lineTo(X(last[0]), H - B0); g.stroke(); g.setLineDash([]); g.fillStyle = '#c92a2a'; g.beginPath(); g.arc(X(last[0]), Y(last[1]), 3.5, 0, 7); g.fill(); }
      g.textAlign = 'left'; g.fillStyle = '#3a4757'; g.fillText(`max ${OS.fmt(Math.max(Math.abs(lim.y0), Math.abs(lim.y1)))} ${th ? 'm' : 'kN'} · now ${last ? OS.fmt(last[1]) : '-'}`, L0 + 6, T0 + 11);
    };
    const draw = () => {
      const S = jobs.map(j => j.last || { state: 'running', progress: {}, elapsed: 0 });
      const tots = S.map(s => s.state === 'done' ? 1 : ((s.progress || {}).total || 0)), tot = tots.reduce((a, b) => a + b, 0) / tots.length, el = Math.max(...S.map(s => s.elapsed || 0));
      const state = S.some(s => s.state === 'running') ? 'running' : S.every(s => s.state === 'done') ? 'done' : S.some(s => s.state === 'cancelled') ? 'cancelled' : S.some(s => s.state === 'done' || s.state === 'incomplete') ? 'incomplete' : 'failed';
      hist.push([el, tot]); if (hist.length > 40) hist.shift();
      const [t0, f0] = hist[0], rate = (tot - f0) / Math.max(1e-6, el - t0), eta = rate > 0 && tot < 1 ? (1 - tot) / rate : null;
      const p0 = S[0].progress || {};
      title.textContent = { running: `Running OpenSees — ${m.name || 'model'}${p0.case ? ' · ' + p0.case : ''}${p0.n ? ` (step ${p0.step}/${p0.n})` : ''}`, done: `Finished ✓ — ${m.name || 'model'}`, failed: 'Analysis failed ✕ (see the log)', cancelled: 'Cancelled — finished cases are kept; Run › Resume continues', incomplete: 'Stopped — partial results kept; Run › Resume continues the unfinished cases' }[state];
      pct.textContent = ` ${(tot * 100).toFixed(1)} %`; time.textContent = ` · ${fmtT(el)} elapsed${eta != null ? ' · ≈ ' + fmtT(eta) + ' left' : ''}`;
      bar.style.width = (Math.max(0, Math.min(1, tot)) * 100).toFixed(1) + '%'; bar.style.background = state === 'failed' ? '#c92a2a' : state === 'incomplete' || state === 'cancelled' ? '#e67700' : state === 'done' ? '#2b8a3e' : '#1663c7';
      if (st.open) {
        bars.innerHTML = '';
        jobs.forEach((j, i) => { const s = S[i], p = s.progress || {};
          bars.append(h('div', { class: 'small', style: { marginTop: '4px' } }, `${j.label}: ${p.case || '—'}${p.n ? ` · step ${p.step}/${p.n}` : ''}${jobs.length === 1 ? ` · case ${Math.min((p.ci || 0) + 1, p.nc || 1)}/${p.nc || '?'}` : ''} ${s.state !== 'running' ? '· ' + s.state : ''}`),
            L.bar(jobs.length === 1 ? (p.case_frac || 0) : tots[i], s.state === 'failed' ? '#c92a2a' : '#0c8599')); });
        const lg = jobs[0].log.slice(-300).concat(jobs.slice(1).map(j => j.log.length ? `[${j.label}] ${j.log[j.log.length - 1]}` : '').filter(Boolean));
        logBox.textContent = lg.join('\n'); logBox.scrollTop = 1e9;
      }
      drawLive();
      return state;
    };
    const merge = async () => {
      // every process that left a results file: finished, stopped after some cases, or cancelled (cases saved so far)
      const R = await Promise.all(jobs.map(j => ['done', 'incomplete', 'cancelled'].includes(j.last.state) ? fetch('/api/result?id=' + j.id).then(r => r.ok ? r.text().then(OS.parseResults) : null).catch(() => null) : null));
      let ok = R.filter(Boolean);
      // resume: cases finished in the earlier run (unchanged model and case definition) are added
      if (resume && resume.keep.length) {
        try { const prev = OS.parseResults(await (await fetch('/api/run-results?group=' + encodeURIComponent(resume.group))).text());
          if (!ok.length) { prev.cases = {}; prev.combos = {}; ok = [prev]; R.push(prev); }
          const tgt = ok[0]; resume.keep.forEach(cn => { if (prev.cases[cn] && !(tgt.cases || {})[cn]) { tgt.cases[cn] = prev.cases[cn]; tgt.cases[cn].resumedFrom = resume.time; } });
          if (!tgt.tests && prev.tests) tgt.tests = prev.tests;
        } catch (e) { OS.say('The finished cases of the earlier run could not be read: ' + e.message); }
      }
      if (!ok.length) throw new Error('no results');
      const base = R[0] || ok[0];
      par.forEach(c => { const parts = R.filter((r, i) => r && jobs[i].ida === c.name && r.cases[c.name]).map(r => r.cases[c.name]); if (parts.length) base.cases[c.name] = OS.Perf.mergeIda(parts); });
      R.forEach((r, i) => { if (r && r !== base && jobs[i].cases) jobs[i].cases.forEach(cn => { if (r.cases && r.cases[cn]) base.cases[cn] = r.cases[cn]; }); if (r && r !== base && !base.tests && r.tests) base.tests = r.tests; });
      if (jobs.length > 1) base.log = jobs.flatMap(j => [`==== ${j.label} ====`].concat(j.log));
      return base;
    };
    const close = () => { rb.classList.remove('show'); rb.innerHTML = ''; };
    const finish = async (state) => {
      foot.innerHTML = '';
      foot.append(btn('Open results folder', () => api('/api/open-folder', { path: jobs[0].last.dir }).catch(() => {})));
      if (state === 'done' || jobs.some(j => ['done', 'incomplete', 'cancelled'].includes(j.last.state)) || (resume && resume.keep.length)) {
        const bad = jobs.filter(j => j.last.state !== 'done');
        if (bad.length && state !== 'cancelled') OS.say(`Some analysis processes did not finish (${bad.map(j => j.label + ': ' + j.last.state).join('; ')}). Cases they finished (and the partial results of an interrupted case) are kept and loaded; the others are missing — see the run log (Show details) for the reason. Run › Run Analysis › Resume continues only the unfinished cases.`);
        try { const r = await merge(); A().loadResults(r, true);
          const miss = run.filter(c => !r.cases[c.name]).map(c => c.name); if (miss.length) OS.say('These selected cases have no results: ' + miss.join(', ') + '. Open "Show details" in the run bar (log) or File › Open Run Results to see why.');
          if (jobs.length > 1 || resume) api('/api/save-result', { id: jobs[0].id, content: JSON.stringify(r) }).catch(() => {}); // merged file next to the main run (for Import Results)
          foot.prepend(btn('▶ Show results', () => A().setMode('post'), 'pri')); if (Object.values(r.cases).some(c => !c.ok)) foot.prepend(btn('⚠ Where did it fail?', () => A().analysisMessages())); A().toast('Results ready — click “Post-processing” or “Show results”', 4000); } catch (e) { OS.say('Could not read results: ' + e.message); }
      }
      foot.append(btn('Close ✕', close));
    };
    foot.append(btn('Cancel run', async () => { await Promise.all(jobs.map(j => api('/api/cancel?id=' + j.id, {}))); }, 'dan'));
    jobs.forEach(j => { j.ssince = 0; });
    const poll = async () => {
      await Promise.all(jobs.map(async j => { if (j.last && j.last.state !== 'running') return; try { const s = await api(`/api/status?id=${j.id}&since=${j.since}&ssince=${j.ssince}`); j.log.push(...(s.log || [])); j.since = s.nlog; j.last = s;
        if (s.series) { s.series.forEach(p => { (st.live[p.c] = st.live[p.c] || []).push(p); st.cur = p.c; }); j.ssince = s.nseries; } } catch (e) { /* retry */ } }));
      const state = jobs.every(j => j.last) ? draw() : 'running';
      if (state === 'running') return setTimeout(poll, 450);
      finish(state);
    };
    poll();
  };

  L.runDialog = () => {
    const m = M(); let res; try { res = OS.makePython(m); } catch (e) { return OS.say('Could not build the model: ' + e.message); }
    const o = { tests: true }, on = c => !(c.run === false || c.run === 'tidak');
    // load cases to run: chosen right here (no separate window), saved with the model
    const list = h('div', { style: { maxHeight: '260px', overflow: 'auto', border: '1px solid #d6dce5', borderRadius: '6px', padding: '4px 8px' } });
    const info = h('div', { class: 'small muted' });
    const drawList = () => { list.innerHTML = '';
      m.cases.forEach(c => list.append(h('label', { style: { display: 'flex', gap: '8px', alignItems: 'center', margin: '2px 0' } },
        h('input', { type: 'checkbox', checked: on(c), onchange: e => { c.run = e.target.checked ? 'ya' : 'tidak'; upd(); } }), h('span', {}, h('b', {}, c.name), ` — ${c.type}${c.prev ? ' (after ' + c.prev + ')' : ''}`))));
      upd(); };
    const upd = () => { const sel = m.cases.filter(on), heavy = sel.filter(c => ['TimeHistory', 'Pushover', 'IDA'].includes(c.type));
      info.textContent = `${sel.length} of ${m.cases.length} cases selected · ${heavy.length} nonlinear (pushover / time history / IDA) · parallel processes on this PC: ${OS.pcSettings().parallel === 'Auto' ? 'Auto = ' + OS.autoParallel() : OS.pcSettings().parallel}`; };
    // ---- resume: the latest earlier run of this model; finished nonlinear cases with unchanged model + case are reused ----
    const resBox = h('div'); let resume = null;
    (async () => {
      try {
        const lst = await api('/api/runs'), nm = m.name || 'model', rn = (lst.runs || []).find(r => r.name === nm || r.name.replace(/\W+/g, '_') === nm.replace(/\W+/g, '_'));
        if (!rn) return;
        const sm = await api('/api/run-summary?group=' + encodeURIComponent(rn.group)), heavyT = ['TimeHistory', 'Pushover', 'IDA'];
        const cur = {}; res.a.cases.forEach(c => { cur[c.name] = c; });
        const reuse = Object.entries(sm.cases).filter(([k, v]) => v.ok && cur[k] && v.hash && v.hash === cur[k].hash && heavyT.includes(cur[k].type)).map(([k]) => k);
        const todo = m.cases.filter(c => heavyT.includes(c.type) && !reuse.includes(c.name));
        const stale = Object.entries(sm.cases).filter(([k, v]) => v.ok && cur[k] && heavyT.includes(cur[k].type) && v.hash !== cur[k].hash).map(([k]) => k);
        const when = new Date(sm.time * 1000).toLocaleString();
        const stateTxt = sm.jobs.map(j => j.state).join(', ');
        resBox.append(h('div', { class: 'note' }, h('b', {}, `Earlier run of this model (${when}; processes: ${stateTxt})`),
          h('div', { class: 'small' }, '✓ Finished, reusable: ' + (reuse.join(', ') || '—')),
          h('div', { class: 'small' }, '↻ Still to run: ' + (todo.map(c => c.name + (sm.cases[c.name] ? ` (${sm.cases[c.name].partial ? 'partial — ' : ''}${sm.cases[c.name].msg || 'failed'})` : ' (not run)')).join(', ') || '—')),
          stale.length ? h('div', { class: 'small' }, '⚠ Changed since that run (will run again): ' + stale.join(', ')) : null,
          reuse.length ? h('div', { class: 'btns' }, btn('Resume: keep the finished cases, run the rest', () => {
            m.cases.forEach(c => { if (reuse.includes(c.name)) c.run = 'tidak'; else if (heavyT.includes(c.type) && c.type !== 'IDA') c.run = 'ya'; });
            resume = { group: sm.group, time: when, keep: reuse.slice() }; drawList();
            info.textContent += ` · RESUME: ${reuse.length} finished case(s) of ${when} are added to the results.`;
          }, 'pri')) : null,
          h('div', { class: 'small muted' }, 'A case that was interrupted is started again from its beginning (OpenSees cannot continue an analysis from a saved state for every element and material). Its partial results stay in the earlier run (File › Open Run Results).')));
      } catch (e) { /* no earlier run / older app */ }
    })();
    OS.Dlg._commitOnX = true; // case choices are kept even when the window is closed with ×
    OS.Dlg.open('Run Analysis (local OpenSees)', h('div', {},
      h('div', { class: 'okbox' }, `Model: ${res.a.stats.nodes} nodes, ${res.a.stats.elements} elements, mass ${res.a.totalMass.toFixed(1)} t.`),
      OS.Dlg.preRunBlock(m, res.a),
      resBox, h('h4', {}, 'Load cases to run'), list,
      h('div', { class: 'btns' }, btn('All', () => { m.cases.forEach(c => { if (c.type !== 'IDA') c.run = 'ya'; }); drawList(); }), btn('None', () => { m.cases.forEach(c => { c.run = 'tidak'; }); drawList(); }),
        btn('Only nonlinear', () => { m.cases.forEach(c => { c.run = ['TimeHistory', 'Pushover', 'IDA', 'NonlinearStatic', 'Modal'].includes(c.type) && c.type !== 'IDA' ? 'ya' : 'tidak'; }); drawList(); })), info,
      OS.Dlg.form(o, [['tests', 'Test materials & sections with OpenSees (for the dialog overlays)', 'check']]),
      h('div', { class: 'small muted' }, `OpenSees: ${(L.info.opensees || {}).ok ? L.info.opensees.version : 'not found'} · CPU ${L.info.cpu || '?'} · RAM ${L.info.ram || '?'} GB · working folder ${L.info.home}`)),
      [btn('Export .py only', () => OS.Dlg.exportPy()), btn('Cancel', () => OS.Dlg.close()), btn('Run', () => { if (!m.cases.some(on)) return OS.say('Select at least one load case.'); OS.Dlg.close(); L.run(o.tests ? [] : ['--no-tests'], resume); }, 'pri')], '680px');
    drawList();
  };

  // Run → local execution when available, otherwise the export dialog
  const hook = () => {
    const D = OS.Dlg; if (!D || D.exportPy) return;
    D.exportPy = D.runDialog; D.runDialog = () => (L.ok ? L.runDialog() : D.exportPy());
  };
  G.addEventListener && G.addEventListener('DOMContentLoaded', () => { hook(); setTimeout(() => L.detect(), 50); });
  hook();
})(typeof window !== 'undefined' ? window : globalThis);
