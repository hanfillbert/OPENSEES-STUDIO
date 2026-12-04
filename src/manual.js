/* OpenSees Studio — E2: user manual and step-by-step tutorials inside the app.
   OS.Manual: chapters with a contents list and search (Help › User Manual), exportable as one HTML file.
   OS.Tutorial: guided lessons in a small panel that stays open while you work; steps that can be detected from the model or
   the results (a new model, a finished run of a given case type) advance by themselves, the others with Next.
   Units used throughout the app: kN, m, s for the model; MPa for material stresses; rad for rotations. */
(function (G) {
  const OS = G.OS, h = OS.h;
  const MN = OS.Manual = {};
  const C = (id, title, html) => ({ id, title, html });
  MN.chapters = [
    C('start', '1. Getting started', `
<p>OpenSees Studio builds a structural model (frames, walls, slabs, links), writes an OpenSeesPy script, runs it and shows the results. The desktop app runs OpenSees on your computer; in the browser you export the script and load the results file back.</p>
<ol><li><b>Start a model</b>: File › New Building Wizard (grid, sections, loads and seismic data in one form), File › New Model (templates), File › Example Library, or File › Import a text model file (.e2k / .s2k) or DXF drawing.</li>
<li><b>Check it</b>: Analyze › Check Model, and Help › Workflow Guide (Shift+Ctrl+G) for the status of each step.</li>
<li><b>Run</b>: Analyze › Run Analysis (F5), tick the cases.</li>
<li><b>Read the results</b>: Display menu (deformed shape, forces, modal results, story response, hinges), Show Tables (Ctrl+T), Design menu.</li>
<li><b>Report</b>: File › Structural Report (Word / PDF).</li></ol>
<p>For a guided first run use Help › Tutorials.</p>`),
    C('units', '2. Units and sign conventions', `
<ul><li>Model: <b>kN, m, s</b>. Loads: kN (point), kN/m (line), kN/m² (area). Mass is derived from weight with g = 9.81 m/s² (Options).</li>
<li>Materials: stresses in <b>MPa</b> (f′c, fy, E); the program converts to kN/m² when the script is written.</li>
<li>Hinges, springs and dampers: force–deformation in kN, m, rad, s.</li>
<li>Global axes: Z is up. Gravity loads act in −Z. Story drift ratio = relative story displacement ÷ story height.</li>
<li>Frame local axes: 1 along the member (i → j), 2 and 3 in the section; Local Axes (Assign › Frame) rotates axes 2–3. Moments follow the right-hand rule about the local axes.</li>
<li>Reactions and base shear are reported in global axes (positive along +X, +Y, +Z).</li></ul>`),
    C('geometry', '3. Geometry: stories, grids, drawing', `
<ul><li>Define › Stories &amp; Grids: story heights and grid coordinates; "Similar to" links stories so that drawing on one also draws on the similar ones.</li>
<li>Draw toolbar: Column, Beam, Brace, Slab, Wall, Opening, Link. Plan @ story and Elevation @ grid set the working view.</li>
<li>Selection scope (toolbar): One story, All stories, Similar stories.</li>
<li>Edit: Replicate (linear or to other stories), Move, Merge Coincident Joints, Interactive Database (Ctrl+E) to edit tables directly.</li></ul>`),
    C('materials', '4. Materials and sections', `
<ul><li>Define › Material Properties: concrete, rebar and structural steel. The Parameter calculator fills every OpenSees argument from f′c or the grade and lists the formulas used; tick Override to keep a test value.</li>
<li>Define › Frame Sections: RC rectangular / circular, steel shapes from the AISC database, built-up sections. <b>Behavior</b>: Elastic (with cracked-section modifiers), Fiber (force-based element, confined core, cover and bars) or Hinge (elastic member with IMK springs computed automatically from the section).</li>
<li>Define › Shell Sections: slabs (membrane / shell, elastic) and walls (elastic shell, layered nonlinear shell, or macro-fiber wall).</li>
<li>Define › Hinges, Springs, Gaps &amp; Dampers: one-dimensional laws for hinges, links, isolators, gaps and dampers.</li>
<li>Existing buildings: Define › Existing Materials &amp; Knowledge Factor (ASCE 41).</li></ul>`),
    C('loads', '5. Loads, load cases and combinations', `
<ul><li>Define › Load Patterns: Dead (with self-weight multiplier 1), Super dead, Live, Roof live, Quake.</li>
<li>Assign › Loads: point loads on joints, distributed loads on frames, uniform loads on slabs (distributed to the beams with the 45° envelope).</li>
<li>Define › Mass Source: which patterns become mass (program default: self-weight + SIDL × 1.0 + Live × 0.3, horizontal mass only — verify against your code).</li>
<li>Define › Seismic Design Data &amp; Load Combinations: SNI 1726 (identical to ASCE 7-16 for these provisions) spectrum from SS, S1 and site class; seismic design category; the strength and service combinations are generated.</li>
<li>Define › Load Cases: Linear static, Modal, Response spectrum, Nonlinear static (gravity), Pushover, Time history, IDA, staged construction, column removal. A nonlinear case can start from another one (field "start from").</li>
<li>Ground motions: Define › Response Spectrum &amp; Time History, Import Ground Motion Record, Ground Motion Suite (scaling and spectral matching).</li></ul>`),
    C('analysis', '6. Running the analysis', `
<ul><li>Analyze › Check Model lists missing sections, unsupported joints, zero-length members and other problems before you run.</li>
<li>Analyze › Run Analysis (F5): tick the cases. In the desktop app the run starts on your computer and the results open when it finishes; heavy cases can run in parallel processes.</li>
<li>Analyze › Solver Settings: algorithm, test, tolerance and step reduction for nonlinear cases (program defaults are a starting point — check convergence messages).</li>
<li>Analyze › Show Analysis Messages and Last Analysis Run Log: what OpenSees reported, step by step.</li>
<li>Analyze › Export OpenSeesPy Script: the full script, to read or run elsewhere. Analyze › OpenSees Command Inspector shows which command each object becomes.</li>
<li>Analyze › Monte Carlo / Parametric Runs: many runs with varied f′c, fy, mass or damping, with statistics and sensitivity.</li></ul>`),
    C('results', '7. Results and post-processing', `
<ul><li>Display › Deformed Shape / Contours / Force Diagrams (F6): pick the case and the step; animate the steps.</li>
<li>Display › Modal Results &amp; Mode Shapes: periods and mass participation.</li>
<li>Display › Story Response Plots: drift, displacement, shear and acceleration over height.</li>
<li>Display › Static Pushover Curve &amp; Performance Point; FEMA P695 Collapse Margin (from IDA); Hinge Results; Damage Heatmap per Story.</li>
<li>Show Tables (Ctrl+T): every model and result table, to Excel.</li>
<li>Charts (left panel in post-processing): any response history, hysteresis loops of hinges and links.</li></ul>`),
    C('design', '8. Design checks', `
<ul><li>Concrete: ACI 318-19 beams (flexure, shear) and columns (P–M–M interaction, shear); SNI 2847 identical to ACI 318-19 for these provisions.</li>
<li>Steel: AISC 360-16 members, AISC 341 seismic provisions, AISC 358 prequalified connections (RBS, WUF-W).</li>
<li>Design › Auto-Design Members turns the design into a nonlinear model (fiber or hinge sections).</li>
<li>Design › Capacity Design Check: strong column – weak beam, joints, panel zones.</li>
<li>Design › Story Drift Check and Soft Story Check (SNI 1726).</li>
<li>Design › Two-way Slab Design &amp; Punching, Foundation Design (footings, pile caps).</li>
<li>Every check lists the clause and the formula; values marked "verify" are program defaults that you should confirm.</li></ul>`),
    C('perf', '9. Performance assessment', `
<ul><li>Design › ASCE 41 Assessment per Member: hinge rotation against IO / LS / CP acceptance criteria, pass / fail shown in 3D, retrofit suggestions for failing members.</li>
<li>Design › Retrofit Proposal: concrete jacket, FRP or steel bracing on selected members.</li>
<li>Damage: Park–Ang index per member, per story and for the building; damage heatmap per story over time.</li>
<li>FEMA P695: collapse margin ratio from an IDA; the spectral shape factor and the uncertainty terms are your input.</li></ul>`),
    C('report', '10. Reports and export', `
<ul><li>File › Structural Report (Word / PDF): cover with document number and revision, revision history, approval block, executive summary with the code checks, model, loads, results and design chapters.</li>
<li>File › Create Report (HTML / PDF): quick report of the current results.</li>
<li>File › Export: model tables to Excel, OpenSeesPy script, step animation video, response dashboard video, pictures.</li></ul>`),
    C('files', '11. Files, versions and examples', `
<ul><li>Models are saved as <code>.oss.json</code>; results as <code>&lt;name&gt;_results.json</code>. In the desktop app the models folder is <code>~/OpenSeesStudio/models</code>.</li>
<li>File › Version History: a version is kept every 5 minutes when the model changed and on every Save (desktop: last 40 files; browser: last 12). Restore is undoable.</li>
<li>File › Example Library: examples by category with what to try and, for validation examples, the reference.</li>
<li>Help › Verification Benchmarks: closed-form checks of the whole chain (model → OpenSees → results).</li></ul>`),
    C('trouble', '12. Troubleshooting', `
<ul><li><b>Nonlinear case does not converge</b>: read Show Analysis Messages; reduce the step (more steps), check that gravity runs first, check hinge and material parameters, try the step-reduction options in Solver Settings.</li>
<li><b>Model is unstable / singular</b>: missing supports, unconnected joints (Merge Coincident Joints), members released at both ends, slabs without diaphragm or stiffness.</li>
<li><b>No results shown</b>: the run finished with errors (see the run log) or the case was not ticked in Run.</li>
<li><b>Strange periods</b>: check the mass source and the units of the added loads (kN/m² vs kN/m).</li>
<li><b>Lost changes</b>: File › Version History.</li></ul>`)];

  const strip = s => s.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&prime;/g, '′').replace(/\s+/g, ' ');
  // search: chapters whose title or text contain every word of the query (case-insensitive), with a short snippet
  MN.search = (q) => { const w = String(q || '').toLowerCase().split(/\s+/).filter(Boolean); if (!w.length) return MN.chapters.map(c => ({ c, snip: '' }));
    return MN.chapters.map(c => { const t = (c.title + ' ' + strip(c.html)).toLowerCase(); if (!w.every(x => t.includes(x))) return null;
      const i = t.indexOf(w[0]), snip = strip(c.html).slice(Math.max(0, i - c.title.length - 40), i - c.title.length + 80).trim(); return { c, snip }; }).filter(Boolean); };
  MN.html = () => `<!DOCTYPE html><html><head><meta charset="utf-8"><title>OpenSees Studio — User Manual</title><style>body{font:14px/1.5 system-ui,sans-serif;max-width:860px;margin:24px auto;padding:0 16px;color:#1d2430}h1{font-size:22px}h2{font-size:17px;margin-top:22px;border-bottom:1px solid #dfe4ec}code{background:#eef1f5;padding:0 3px}</style></head><body><h1>OpenSees Studio ${OS.APP_VERSION || ''} — User Manual</h1><ol>${MN.chapters.map(c => `<li><a href="#${c.id}">${c.title.replace(/^\d+\.\s*/, '')}</a></li>`).join('')}</ol>${MN.chapters.map(c => `<h2 id="${c.id}">${c.title}</h2>${c.html}`).join('\n')}</body></html>`;
  MN.dialog = (start) => {
    const D = OS.Dlg, st = { id: start || MN._last || 'start', q: '' }, toc = h('div', { style: { width: '210px', flex: 'none', borderRight: '1px solid #dfe4ec', paddingRight: '8px', overflow: 'auto', maxHeight: '62vh' } }),
      page = h('div', { class: 'qg', style: { flex: '1', overflow: 'auto', maxHeight: '62vh', paddingLeft: '4px' } }),
      box = h('input', { type: 'search', placeholder: 'Search the manual…', style: { width: '100%', marginBottom: '6px' }, oninput: e => { st.q = e.target.value; draw(); } });
    const draw = () => { toc.innerHTML = ''; const hits = MN.search(st.q); if (hits.length && !hits.some(x => x.c.id === st.id)) st.id = hits[0].c.id; MN._last = st.id;
      hits.forEach(({ c, snip }) => toc.append(h('div', { style: { padding: '3px 4px', cursor: 'pointer', borderRadius: '4px', background: c.id === st.id ? '#e6efff' : '' }, onclick: () => { st.id = c.id; draw(); } }, c.title, snip ? h('div', { class: 'small' }, '…' + snip + '…') : '')));
      if (!hits.length) toc.append(h('div', { class: 'small' }, 'No match.'));
      const c = MN.chapters.find(x => x.id === st.id) || MN.chapters[0]; page.innerHTML = `<h3 style="margin-top:0">${c.title}</h3>` + c.html; };
    draw();
    D.open('User Manual — OpenSees Studio', h('div', {}, box, h('div', { style: { display: 'flex', gap: '10px' } }, toc, page)),
      [h('button', { class: 'btn', onclick: () => { D.close(); OS.Tutorial.dialog(); } }, 'Tutorials…'), h('button', { class: 'btn', onclick: () => OS.App.download('OpenSees_Studio_Manual.html', MN.html(), 'text/html') }, 'Save as HTML'), h('button', { class: 'btn pri', onclick: () => D.close() }, 'Close')], '900px');
  };

  // ---------- tutorials ----------
  const T = OS.Tutorial = {};
  const A = () => OS.App, D = () => OS.Dlg;
  const ranType = (type) => (s) => { const R = A().R; return !!R && R !== s.R0 && Object.values(R.cases || {}).some(r => r && r.caseType === type); };
  const ranAny = (s) => { const R = A().R; return !!R && R !== s.R0 && Object.keys(R.cases || {}).length > 0; };
  const newModel = (s) => A().M !== s.M0 && A().M.frames.length > 0;
  const lib = (file) => async () => { const e = OS.Library.list.find(x => x.file === file); const r = await OS.Library.load(e); if (r.error) return OS.say(r.error); A().snapshot(); A().replaceModel(r.M); A().viewer && A().viewer.setView('3D'); };
  T.lessons = [
    { id: 'first', title: 'Your first building: wizard → run → results → report', steps: [
      { t: 'Create a building', d: 'Open File › New Building Wizard. Keep the defaults or type your own spans, story count and site data, then press Create Model.', act: ['Open the wizard', () => OS.BuildWiz.dialog()], done: newModel },
      { t: 'Look at the model', d: 'Rotate the 3D view (right-drag), then use Plan @ story and Elevation @ grid in the toolbar. The left panel lists stories, sections and loads.' },
      { t: 'Check the model', d: 'Analyze › Check Model. Fix anything marked as an error before running.', act: ['Check Model', () => D().checkModel()] },
      { t: 'Review loads and cases', d: 'Define › Load Cases lists what will run (dead, live, modal, response spectrum …). Define › Load Combinations shows the generated combinations.', act: ['Load Cases', () => D().cases()] },
      { t: 'Run the analysis', d: 'Analyze › Run Analysis (F5), tick the linear cases and run. This step finishes by itself when results arrive.', act: ['Run…', () => D().runDialog()], done: ranAny },
      { t: 'Periods and mode shapes', d: 'Display › Modal Results & Mode Shapes: the first periods and the mass participation (≥ 90 % needed).' },
      { t: 'Drift', d: 'Design › Story Drift Check: story drift ratio against the limit of the code for each case and combination.', act: ['Drift check', () => OS.Tables.view(['Drift check: all cases & combinations'])] },
      { t: 'Report', d: 'File › Structural Report (Word / PDF). Fill in the project data and download.', act: ['Report…', () => OS.Report.dialog()] }] },
    { id: 'pushover', title: 'Pushover with automatic plastic hinges', steps: [
      { t: 'Open the example', d: 'Open the 5-story frame with automatic IMK hinges from File › Example Library › Buildings.', act: ['Open it for me', lib('Rangka5_SendiPlastis_IMKotomatis_PushoverSampaiCP.oss.json')], done: newModel },
      { t: 'See how a hinge is defined', d: 'Define › Frame Sections, pick a column section: Behavior = Hinge, hinge properties = Automatic IMK. Check ν = P/(Ag·f′c) and the length L.', act: ['Frame Sections', () => D().frameSections()] },
      { t: 'Run gravity and pushover', d: 'Analyze › Run Analysis, tick GRAV-NL and the pushover case. Finishes by itself when the pushover results arrive.', act: ['Run…', () => D().runDialog()], done: ranType('Pushover') },
      { t: 'Pushover curve', d: 'Display › Static Pushover Curve & Performance Point: base shear against roof displacement, and the performance point for the spectrum.', act: ['Pushover curve', () => D().performancePoint()] },
      { t: 'Hinges', d: 'Display › Hinge Results, and the deformed shape (F6) with hinge colours by state (IO / LS / CP).' },
      { t: 'Member assessment', d: 'Design › ASCE 41 Assessment per Member: pass / fail per member and retrofit suggestions.', act: ['ASCE 41', () => OS.A41.dialog()] }] },
    { id: 'nltha', title: 'Nonlinear time history of a 3D frame', steps: [
      { t: 'Open the example', d: 'Open the 3D frame with a shear wall from File › Example Library › Learning.', act: ['Open it for me', lib('Latihan_Portal3D_ShearWall_NLTHA.oss.json')], done: newModel },
      { t: 'The ground motion', d: 'Define › Response Spectrum & Time History: the record, its time step and units (g). Ground Motion Suite scales or matches records to a target spectrum.', act: ['Functions', () => D().functions()] },
      { t: 'Run', d: 'Analyze › Run Analysis, tick gravity and the time-history case. Finishes by itself when the results arrive.', act: ['Run…', () => D().runDialog()], done: ranType('TimeHistory') },
      { t: 'Story response', d: 'Display › Story Response Plots: peak drift, residual drift and floor acceleration over height, with the time history below.' },
      { t: 'Animation and damage', d: 'File › Step animation (MP4 / WebM), and Display › Damage Heatmap per Story.' }] }];
  T.state = null;
  T.start = (id, k = 0) => { const L = T.lessons.find(x => x.id === id); if (!L) return; T.state = { L, k, M0: A().M, R0: A().R }; T.save(); T.panel(); T.tick(); };
  T.save = () => { try { localStorage.setItem('oss_tutorial', T.state ? JSON.stringify({ id: T.state.L.id, k: T.state.k }) : ''); } catch (e) { /* no storage */ } };
  T.go = (k) => { const s = T.state; if (!s) return; s.k = Math.max(0, Math.min(s.L.steps.length, k)); s.M0 = A().M; s.R0 = A().R; T.save(); T.panel(); };
  T.close = () => { T.state = null; T.save(); clearInterval(T._timer); T._timer = null; const p = document.getElementById('ossTutorial'); if (p) p.remove(); };
  // automatic steps: done() compares the model / results with those at the start of the step
  T.check = () => { const s = T.state; if (!s || s.k >= s.L.steps.length) return false; const st = s.L.steps[s.k]; if (st.done && st.done(s)) { T.go(s.k + 1); return true; } return false; };
  T.tick = () => { clearInterval(T._timer); T._timer = setInterval(() => { if (!T.state) return clearInterval(T._timer); T.check(); }, 800); };
  T.panel = () => {
    const s = T.state; let p = document.getElementById('ossTutorial'); if (!p) { p = h('div', { id: 'ossTutorial', style: { position: 'fixed', right: '16px', bottom: '16px', width: '340px', zIndex: 900, background: '#fff', border: '1px solid #c9daf8', borderRadius: '8px', boxShadow: '0 6px 24px rgba(0,0,0,.18)', padding: '10px 12px', font: '13px/1.45 system-ui,sans-serif', color: '#1d2430' } }); document.body.append(p); }
    p.innerHTML = ''; const n = s.L.steps.length, fin = s.k >= n, st = s.L.steps[s.k];
    p.append(h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' } }, h('b', { style: { fontSize: '12px', color: '#3a5fa8' } }, 'Tutorial · ' + s.L.title), h('button', { class: 'btn', title: 'Close the tutorial', onclick: () => T.close() }, '×')),
      h('div', { style: { height: '4px', background: '#eef1f5', borderRadius: '2px', margin: '4px 0 8px' } }, h('div', { style: { height: '4px', width: (100 * Math.min(s.k, n) / n) + '%', background: '#2f6fe0', borderRadius: '2px' } })));
    if (fin) { p.append(h('div', {}, h('b', {}, 'Done! '), 'You finished this lesson. Help › Tutorials has the others, Help › User Manual explains each menu.'), h('div', { class: 'btns', style: { marginTop: '8px' } }, h('button', { class: 'btn', onclick: () => T.go(0) }, 'Restart'), h('button', { class: 'btn', onclick: () => { T.close(); T.dialog(); } }, 'Other lessons…'), h('button', { class: 'btn pri', onclick: () => T.close() }, 'Close'))); return; }
    p.append(h('div', { style: { fontWeight: 600 } }, `Step ${s.k + 1} of ${n}: ${st.t}`), h('div', { style: { margin: '4px 0 8px' } }, st.d),
      st.done ? h('div', { class: 'small', style: { color: '#6b7380', marginBottom: '6px' } }, 'This step moves on by itself when it is done.') : '',
      h('div', { class: 'btns' }, h('button', { class: 'btn', disabled: s.k === 0, onclick: () => T.go(s.k - 1) }, 'Back'), st.act ? h('button', { class: 'btn', onclick: () => st.act[1]() }, st.act[0]) : '', h('button', { class: 'btn pri', onclick: () => T.go(s.k + 1) }, st.done ? 'Skip' : 'Next')));
  };
  T.dialog = () => { const Dl = D(); let saved = null; try { saved = JSON.parse(localStorage.getItem('oss_tutorial') || 'null'); } catch (e) { saved = null; }
    const body = h('div', {}, h('div', { class: 'small', style: { marginBottom: '8px' } }, 'Each lesson opens a small panel in the corner that stays while you work with the menus. Steps that can be detected (a new model, finished results) move on by themselves.'),
      ...T.lessons.map(L => h('div', { style: { border: '1px solid #dfe4ec', borderRadius: '6px', padding: '8px 10px', margin: '6px 0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' } },
        h('div', {}, h('b', {}, L.title), h('div', { class: 'small' }, L.steps.map(x => x.t).join(' → '))),
        h('div', { class: 'btns', style: { flexWrap: 'nowrap' } }, saved && saved.id === L.id && saved.k > 0 && saved.k < L.steps.length ? h('button', { class: 'btn', onclick: () => { Dl.close(); T.start(L.id, saved.k); } }, 'Continue') : '', h('button', { class: 'btn pri', onclick: () => { Dl.close(); T.start(L.id); } }, 'Start')))));
    Dl.open('Tutorials', body, [h('button', { class: 'btn', onclick: () => { Dl.close(); MN.dialog(); } }, 'User Manual…'), h('button', { class: 'btn pri', onclick: () => Dl.close() }, 'Close')], '720px'); };
})(typeof window !== 'undefined' ? window : globalThis);
