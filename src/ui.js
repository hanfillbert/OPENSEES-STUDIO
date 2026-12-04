/* OpenSees Studio — application shell: menus, toolbar, explorer, properties, drawing tools */
(function (G) {
  const OS = G.OS;
  const $ = (s, r = document) => r.querySelector(s);
  const h = (tag, attrs = {}, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (k === 'style' && typeof v === 'object') Object.assign(e.style, v);
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (k === 'html') e.innerHTML = v;
      else if (v !== false && v != null) e.setAttribute(k, v === true ? '' : v);
    }
    kids.flat().forEach(k => k != null && e.append(k.nodeType ? k : document.createTextNode(k)));
    return e;
  };
  OS.h = h; OS.$ = $;
  // in-page replacements for alert/confirm/prompt (blocked inside sandboxed frames)
  OS.say = (msg) => OS.App && OS.App.toast ? OS.App.toast(msg, 4500) : console.log(msg);
  OS.ask = (opt, cb) => {
    const ov = h('div', { style: { position: 'fixed', inset: '0', background: 'rgba(10,20,35,.45)', zIndex: 90, display: 'flex', alignItems: 'center', justifyContent: 'center' } });
    const inp = opt.input === false ? null : (opt.multi ? h('textarea', { rows: 8, style: { width: '100%', fontFamily: 'Consolas,monospace' } }) : h('input', { type: 'text', style: { width: '100%' } }));
    if (inp) inp.value = opt.def ?? '';
    const close = () => ov.remove();
    const ok = () => { const v = inp ? inp.value : true; close(); cb(v); };
    ov.append(h('div', { class: 'dlg', style: { width: 'min(520px,94vw)' } }, h('div', { class: 'hd' }, h('span', {}, opt.title || 'OpenSees Studio')),
      h('div', { class: 'bd' }, h('div', { style: { marginBottom: '8px' } }, opt.text || ''), inp),
      h('div', { class: 'ft' }, h('button', { class: 'btn', onclick: close }, 'Cancel'), h('button', { class: 'btn pri', onclick: ok }, opt.okText || 'OK'))));
    document.body.append(ov); inp && inp.focus();
    if (inp && !opt.multi) inp.addEventListener('keydown', e => { if (e.key === 'Enter') ok(); });
  };
  OS.confirm2 = (text, cb) => OS.ask({ text, input: false, okText: 'Yes' }, () => cb());
  const ICON = {
    select: '<path d="M5 3l12 7-5 1.5L9 17z"/>', col: '<rect x="8" y="2" width="4" height="16"/>', beam: '<rect x="2" y="8" width="16" height="4"/>',
    brace: '<path d="M3 17L17 3M3 3v14h14V3z"/>', slab: '<path d="M2 12l6-5h10l-6 5z"/>', wall: '<rect x="4" y="3" width="12" height="14"/><path d="M4 8h12M4 13h12"/>',
    link: '<path d="M2 10h3l1.5-4 3 8 3-8 1.5 4h4"/>', plan: '<rect x="3" y="3" width="14" height="14"/><path d="M3 10h14M10 3v14"/>', elev: '<path d="M3 17h14M5 17V5h10v12M5 11h10"/>',
    d3: '<path d="M10 2l7 4v8l-7 4-7-4V6zM10 10l7-4M10 10v8M10 10L3 6"/>', fit: '<path d="M3 7V3h4M13 3h4v4M17 13v4h-4M7 17H3v-4"/>', undo: '<path d="M7 5L3 9l4 4M3 9h9a5 5 0 010 10h-2"/>',
    redo: '<path d="M13 5l4 4-4 4M17 9H8a5 5 0 000 10h2"/>', run: '<path d="M6 3l11 7-11 7z"/>', up: '<path d="M10 4l5 6H5zM10 10v6"/>', dn: '<path d="M10 16l5-6H5zM10 10V4"/>',
    hole: '<rect x="2" y="2" width="16" height="16"/><rect x="7" y="7" width="6" height="6" stroke-dasharray="2 1.5"/>',
    del: '<path d="M4 6h12M8 6V3h4v3M6 6l1 11h6l1-11"/>', sup: '<path d="M10 4v8M4 16l6-4 6 4z"/>', load: '<path d="M10 2v12M6 10l4 4 4-4M3 18h14"/>', ext: '<path d="M3 7l5-4h9v10l-5 4H3zM8 3v10h9M3 7h9v10"/>',
  };
  ICON.orbit = '<path d="M10 3a7 7 0 1 1-6.3 4"/><path d="M2 3v4h4"/>'; ICON.pan = '<path d="M10 2v16M2 10h16M10 2l-2 2M10 2l2 2M10 18l-2-2M10 18l2-2M2 10l2-2M2 10l2 2M18 10l-2-2M18 10l-2 2"/>';
  ICON.zoom = '<circle cx="8" cy="8" r="5"/><path d="M12 12l6 6"/>'; ICON.zin = '<circle cx="8" cy="8" r="5"/><path d="M12 12l6 6M6 8h4M8 6v4"/>'; ICON.zout = '<circle cx="8" cy="8" r="5"/><path d="M12 12l6 6M6 8h4"/>';
  ICON.snap = '<path d="M4 4h4v4H4zM12 12h4v4h-4zM8 6h4M6 8v4"/>';
  ICON.grid = '<path d="M6 2v16M14 2v16M2 6h16M2 14h16"/><circle cx="6" cy="2.5" r="1.6"/><circle cx="14" cy="2.5" r="1.6"/>';
  const ico = (k) => `<svg viewBox="0 0 20 20">${ICON[k]}</svg>`;

  const App = {
    M: null, sel: new Set(), tool: 'select', undo: [], redo: [], R: null, mode: 'model', drawPts: [], allStories: false,
    curFrameSec: null, curShellSec: null, curLink: null,
    init() {
      this.M = this.loadAutosave() || OS.templateModel({ nx: 3, ny: 3, ns: 4, walls: 'core', name: 'Example-4-Story-Building' });
      this.layout();
      this.viewer = new OS.Viewer($('#vp'), this);
      setTimeout(() => { this.viewer.setView('3D'); this.refreshAll(); }, 30);
      document.addEventListener('keydown', e => this.key(e));
      document.addEventListener('click', e => { if (!e.target.closest('.menu')) document.querySelectorAll('.menu.open').forEach(m => m.classList.remove('open')); });
      setInterval(() => this.autosave(), 15000);
      if (OS.Versions) OS.Versions.start(this);
      try { if (window.claude && window.claude.use) window.claude.use('downloads').then(d => { this.dl = d; }, () => {}); } catch (e) { /* not in artifact frame */ }
    },
    // ---------- persistence ----------
    autosave() { try { localStorage.setItem('oss_autosave', JSON.stringify(this.M)); } catch (e) { /* storage unavailable */ } },
    loadAutosave() { try { const s = localStorage.getItem('oss_autosave'); return s ? OS.migrate(JSON.parse(s)) : null; } catch (e) { return null; } },
    snapshot() { this.undo.push(JSON.stringify(this.M)); if (this.undo.length > 60) this.undo.shift(); this.redo = []; },
    doUndo() { if (!this.undo.length) return this.toast('Nothing to undo'); this.redo.push(JSON.stringify(this.M)); this.M = JSON.parse(this.undo.pop()); this.sel.clear(); this.refreshAll(); },
    doRedo() { if (!this.redo.length) return; this.undo.push(JSON.stringify(this.M)); this.M = JSON.parse(this.redo.pop()); this.sel.clear(); this.refreshAll(); },
    changed() { this.refreshAll(); },
    toast(msg, ms = 2200) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(this._tt); this._tt = setTimeout(() => t.classList.remove('show'), ms); },
    // ---------- layout ----------
    layout() {
      document.body.innerHTML = '';
      const app = h('div', { id: 'app' },
        h('div', { id: 'titlebar' }, h('div', { class: 'logo', html: (OS.LOGO_SVG ? `<i class="lgico">${OS.LOGO_SVG}</i>` : '') + 'OpenSees <span>Studio</span>' }), h('span', { class: 'badge' }, 'OpenSeesPy'), h('div', { id: 'menubar' }),
          h('div', { id: 'modeTabs' }, ...[['model', 'Pre-processing'], ['analysis', 'Analysis'], ['post', 'Post-processing']].map(([k, l]) => h('button', { id: 'tab_' + k, class: k === 'model' ? 'on' : '', onclick: () => this.setMode(k) }, l))),
          h('div', { id: 'modeSwitch' }, h('button', { id: 'mModel', class: 'on' }), h('button', { id: 'mPost' })),
          h('button', { class: 'tbtn', id: 'themeBtn', onclick: () => { OS.setTheme(OS.theme === 'dark' ? 'light' : 'dark'); $('#themeBtn').textContent = OS.theme === 'dark' ? 'Light mode' : 'Dark mode'; } }, OS.theme === 'dark' ? 'Light mode' : 'Dark mode'),
          h('div', { class: 'spacer' }), h('div', { class: 'fname', id: 'fname' })),
        h('div', {}, h('div', { id: 'toolbar' })),
        h('div', { id: 'runbar' }),
        h('div', { id: 'main' },
          h('div', { id: 'left' }, h('div', { class: 'ph' }, 'Model'), h('div', { class: 'tree', id: 'tree' })),
          h('div', { id: 'center' }, h('div', { id: 'vpwrap' }, h('div', { class: 'vcell', id: 'vcell0' }, h('canvas', { id: 'vp' })), h('div', { id: 'vptitle' }), h('div', { id: 'legend' }),
            h('div', { id: 'vphelp', html: 'Right-drag: orbit · Middle/Shift+right: pan · Wheel: zoom · Left-drag: box select' })), h('div', { id: 'modal' }), h('div', { id: 'dock' })),
          h('div', { id: 'right' }, h('div', { class: 'ph' }, h('span', { id: 'rtitle' }, 'Properties'), h('span', { class: 'small muted', id: 'rsub' })), h('div', { id: 'props', class: 'pp' }))),
        h('div', { id: 'statusbar' }, h('span', { id: 'stSel' }), h('span', { id: 'stInfo' }), h('span', { class: 'sp' }), h('span', { id: 'stXY' }), h('span', {}, 'Units: kN, m, t, s · MPa, mm')));
      document.body.append(app, h('div', { id: 'toast' }), h('div', { class: 'tip', id: 'tip' }));
      this.buildMenus(); this.buildToolbar();
    },
    menuDef() {
      const D = OS.Dlg;
      return [
        ['File', [['New Model…', () => D.newModel(), 'Ctrl+N'], ['New Building Wizard (grid, sections, SNI loads and seismic)…', () => OS.BuildWiz.dialog()], ['Example Library (learning, buildings, walls, validation, import)…', () => OS.Library.dialog()], ['Open…', () => this.openFile(), 'Ctrl+O'], ['Close (new empty model)…', () => D.newModel(), 'Shift+Ctrl+E'], '-',
          ['Save', () => this.saveFile(), 'Ctrl+S'], ['Save As…', () => this.saveAs(), 'Shift+Ctrl+S'], ['Version History (autosaved versions)…', () => OS.Versions.dialog()], '-',
          ['Import', [['Text model file (.e2k / .s2k)…', () => OS.Import.dialog()], ['DXF drawing (lines, polylines, 3D faces)…', () => OS.Import.dxfDialog()], ['Analysis results (.json)…', () => this.importResults()]]],
          ['Export', [['OpenSeesPy script (.py)…', () => (D.exportPy || D.runDialog)()], ['Model tables to Excel…', () => OS.Tables.open()]]], '-',
          ['Create Video', [['Step animation (MP4 / WebM)…', () => OS.PostX.animate()], ['Response dashboard video…', () => { if (this.mode !== 'post') this.setMode('post'); if (this.R) OS.Dash.open(); }]]],
          ['Capture Picture (current view, PNG)', () => this.capturePicture()], ['Create Report (HTML / PDF)…', () => OS.PostX.report()], ['Structural Report (Word / PDF)…', () => OS.Report.dialog()], '-',
          ['Project Information…', () => this.projectInfo()], ['Show Run Folders & Logs (input / output files)…', () => OS.Local.openRuns(), 'Shift+Ctrl+F'], '-',
          ['Examples', [['Building + core wall', () => this.loadExample('core')], ['3D frame (NLTHA exercise)', () => this.loadExample('portal')], ['Base isolation', () => this.loadExample('iso')]]]]],
        ['Edit', [['Undo', () => this.doUndo(), 'Ctrl+Z'], ['Redo', () => this.doRedo(), 'Ctrl+Y'], '-', ['Copy', () => OS.Edit.copy(), 'Ctrl+C'], ['Paste…', () => OS.Edit.paste(), 'Ctrl+V'], ['Delete', () => this.deleteSel(), 'Delete'], ['Merge Coincident Joints', () => { this.snapshot(); const n = OS.mergeJoints(this.M); if (n) { this.sel.clear(); this.refreshAll(); } else this.undo.pop(); this.toast(n ? `Merged ${n} coincident joint(s) (Undo: Ctrl+Z)` : 'No coincident joints (tolerance 1 mm)'); }], '-',
          ['Edit Stories and Grid Systems…', () => D.storiesGrids()], '-', ['Interactive Database…', () => D.dbTables(), 'Ctrl+E'], '-',
          ['Replicate (linear)…', () => OS.Edit.replicate(), 'Ctrl+D'], ['Replicate to Other Stories…', () => D.replicate(), 'Ctrl+R'], ['Move Joints / Frames / Shells…', () => OS.Edit.move(), 'Ctrl+M']]],
        ['View', [['Set 3D View', () => this.viewer.setView('3D'), 'Shift+Ctrl+F3'], ['Set Plan View…', () => D.pickPlan(), 'Shift+Ctrl+F1'], ['Set Elevation View…', () => D.pickElev(), 'Shift+Ctrl+F2'],
          ['3D View Presets', [['Isometric', () => this.viewer.preset('iso')], ['Top (XY)', () => this.viewer.preset('top')], ['Front (XZ)', () => this.viewer.preset('front')], ['Side (YZ)', () => this.viewer.preset('side')]]], '-',
          ['Set Display Options…', () => this.displayOptions(), 'Ctrl+W'], '-',
          ['Restore Full View', () => this.viewer.fit(), 'F3'], ['Zoom In One Step', () => this.viewer.zoomBy(1.25), 'Shift+F2'], ['Zoom Out One Step', () => this.viewer.zoomBy(0.8), 'Shift+F3'], ['Pan', () => this.setNav('pan'), 'F10'], ['Orbit', () => this.setNav('orbit')], '-',
          ['Show Axes', () => { this.viewer.opts.axes = !this.viewer.opts.axes; this.viewer.dirty = true; }], ['Show Grid Lines', () => { this.viewer.opts.grid = !this.viewer.opts.grid; this.viewer.dirty = true; }], '-',
          ['Show Selected Objects Only', () => OS.Sel.showSelectedOnly(), 'Shift+Ctrl+J'], ['Invert Visibility of Objects', () => OS.Sel.invertVisibility()], ['Make Selected Objects Invisible', () => OS.Sel.hideSelected()], ['Restore Previous Visibility', () => OS.Sel.prevVisibility()], ['Show All Objects', () => OS.Sel.showAll(), 'Shift+Ctrl+A'], '-',
          ['Refresh View', () => { this.viewer.dirty = true; this.refreshTree && this.refreshTree(); }, 'Shift+Ctrl+V']]],
        ['Define', [['Material Properties…', () => D.materials()], ['Existing Materials & Knowledge Factor (ASCE 41)…', () => OS.Exist.dialog()],
          ['Section Properties', [['Frame Sections…', () => D.frameSections()], ['Shell Sections (Slab / Wall)…', () => D.shellSections()], ['Rebar / Profile / Grade Database…', () => D.database()]]],
          ['Spring Properties', [['Hinges, Springs, Gaps & Dampers (uniaxial laws)…', () => D.uniaxial()], ['Link / Support Spring Properties…', () => D.links()]]],
          ['Diaphragms…', () => D.diaphragms()], ['Pier Labels…', () => OS.Groups.definePiers()], ['Spandrel Labels…', () => OS.Groups.defineSpandrels()], '-', ['Group Definitions…', () => OS.Groups.defineGroups()], ['Section Cuts…', () => OS.Groups.defineCuts()], '-',
          ['Functions', [['Response Spectrum & Time History…', () => D.functions()], ['Import Ground Motion Record…', () => D.importGM ? D.importGM() : D.functions()], ['SNI 1726 Spectrum from Site (SS, S1, site class)…', () => { const m = OS.App.M; let f = m.functions.find(x => x.type === 'RS'); if (!f) { f = { name: 'RS-SNI', type: 'RS', SDS: 0.8, SD1: 0.5, TL: 6 }; m.functions.push(f); } D.siteSpectrum(f, true); }], ['Ground Motion Suite: scaling & spectral matching…', () => OS.GM.dialog()]]], '-',
          ['Mass Source…', () => D.massSource()], '-', ['Load Patterns…', () => D.patterns()], ['Auto Seismic Loads (SNI 1726 §7.8)…', () => D.autoSeismic()], ['Load Cases…', () => D.cases()], ['Load Combinations…', () => D.combos()], ['Seismic Design Data & Load Combinations (SNI 1726 / ASCE 7-16)…', () => OS.ComboGen.dialog()], '-',
          ['Stories & Grids…', () => D.storiesGrids()]]],
        ['Draw', [['Select Object', () => this.setTool('select')], '-',
          ['Draw Beam / Column / Brace Objects', [['Column', () => this.setTool('drawColumn')], ['Beam', () => this.setTool('drawBeam')], ['Brace', () => this.setTool('drawBrace')]]],
          ['Draw Floor / Wall Objects', [['Floor slab (grid bay or polygon)', () => this.setTool('drawSlab')], ['Shear wall', () => this.setTool('drawWall')], ['Opening in slab / wall', () => this.setTool('drawOpening')]]],
          ['Draw Links', () => this.setTool('drawLink')], '-', ['Draw Grids (Stories & Grids)…', () => D.storiesGrids()], '-',
          ['Snap Options…', () => OS.Edit.snapMenu(document.querySelector('#tbSnap') || document.querySelector('#menubar'))], ['Ortho On / Off', () => { this.viewer.snapOpt.ortho = !this.viewer.snapOpt.ortho; this.updateToolbar(); this.toast('Ortho ' + (this.viewer.snapOpt.ortho ? 'on' : 'off'), 1200); }, 'F8'], '-',
          ['Story Scope', [['One story', () => OS.Sel.setScope('one')], ['All stories', () => OS.Sel.setScope('all')], ['Similar stories', () => OS.Sel.setScope('similar')]]]]],
        ['Select', OS.Sel.menu()],
        ['Assign', [['Joint', [['Restraints…', () => D.assignRestraint()], ['Support Springs…', () => D.assignSpring()], ['Monitoring Points (instruments)…', () => D.assignMonitor()]]],
          ['Frame', [['Section Property…', () => D.assignFrameSection()], ['End Releases…', () => D.assignReleases()], ['Local Axes…', () => D.assignAngle()], '-', ['Pier Label…', () => OS.Groups.assignPier()], ['Spandrel Label…', () => OS.Groups.assignSpandrel()]]],
          ['Shell', [['Section Property…', () => D.assignShellSection()], '-', ['Pier Label…', () => OS.Groups.assignPier()], ['Spandrel Label…', () => OS.Groups.assignSpandrel()], ['Automatic Pier Labels (one per wall in plan)', () => OS.Groups.autoPiers()]]], '-',
          ['Joint Loads', [['Forces / Moments…', () => D.assignNodalLoad()]]], ['Frame Loads', [['Distributed…', () => D.assignFrameLoad()]]], ['Shell Loads', [['Uniform…', () => D.assignAreaLoad()]]],
          ['Loads (joints / frames / shells together)…', () => D.assignLoad()], '-', ['Assign Objects to Group…', () => OS.Groups.assignGroup()], '-', ['Quick Assign…', () => OS.Edit.quickAssign()]]],
        ['Analyze', [['Check Model…', () => D.checkModel()], '-', ['Set Load Cases To Run…', () => D.runCases()], ['Analysis Options (output, computer)…', () => D.analysisOptions()], ['Solver Settings…', () => D.solverSettings()], '-',
          ['Run Analysis', () => D.runDialog(), 'F5'], ['Merge / Open Analysis Results…', () => OS.Local.openRuns()], '-', ['Laboratory Specimen 2D (column, joint, wall)…', () => OS.Spec.dialog()], '-', ['Monte Carlo / Parametric Runs (batch)…', () => OS.Batch.dialog()], '-',
          ['Show Analysis Messages…', () => this.analysisMessages()], ['Last Analysis Run Log…', () => this.analysisMessages(true)], '-', ['Export OpenSeesPy Script…', () => (D.exportPy || D.runDialog)()], ['OpenSees Command Inspector…', () => OS.Inspect.dialog()]]],
        ['Display', [['Undeformed Shape', () => this.setMode('model'), 'F4'], ['Load Assigns', [['Show Loads…', () => D.showLoads()], ['Slab Load Distribution (45° envelope)', () => { this.viewer.opts.showDist = !this.viewer.opts.showDist; this.viewer.dirty = true; }]]], '-',
          ['Deformed Shape / Contours / Force Diagrams', () => this.setMode('post'), 'F6'],
          ['Modal Results & Mode Shapes…', () => { if (!this.R) return OS.say('Run an analysis with a Modal case first.'); if (this.mode !== 'post') this.setMode('post'); OS.Post.modalWindow(); }], '-',
          ['Story Response Plots (dashboard)…', () => { if (this.mode !== 'post') this.setMode('post'); if (this.R) OS.Dash.open(); else OS.say('No results loaded.'); }],
          ['Static Pushover Curve & Performance Point…', () => D.performancePoint()], ['FEMA P695 Collapse Margin (IDA)…', () => OS.Perf.p695Dialog()], ['Compare with Experiment (laboratory test)…', () => OS.Lab.dialog()], ['Hinge Results…', () => OS.Tables.view(['Plastic hinges'])], ['Damage Heatmap per Story…', () => { if (this.mode !== 'post') this.setMode('post'); OS.PostX.damageDialog(); }], '-',
          ['Show Tables…', () => OS.Tables.open(), 'Ctrl+T']]],
        ['Design', [['Auto-Design Members (ACI 318-19 / AISC 360-16) → Nonlinear Model…', () => OS.AutoDesign.dialog()], ['Capacity Design Check (strong column – weak beam, joints, panel zones)…', () => OS.Cap.dialog()], ['Optimize Design (design – analysis iterations)…', () => OS.Optim.dialog()], ['Material Quantity Estimate (concrete, rebar, steel)…', () => OS.Qty.dialog()], ['Two-way Slab Design & Punching (ACI 318-19)…', () => OS.Tables.view(['Two-way slab design (Wood–Armer, ACI 318-19)', 'Punching shear at slab–column joints (ACI 318-19 §22.6)'])], ['Foundation Design: Footings / Pile Caps (ACI 318-19)…', () => OS.Found.dialog()], ['ASCE 41 Assessment per Member + Retrofit Suggestions (existing building)…', () => OS.A41.dialog()], ['Retrofit Proposal: Concrete Jacket / FRP / Steel Bracing (selected members)…', () => OS.Retrofit.dialog()], '-', ['Concrete Frame Design (ACI 318-19)', [['Beams: flexure & shear…', () => OS.Tables.view(['Concrete design: beams (ACI 318-19)'])], ['Columns: P–M–M & shear…', () => OS.Tables.view(['Concrete design: columns (ACI 318-19)'])], ['Beams and columns…', () => OS.Tables.view(['Concrete design: beams (ACI 318-19)', 'Concrete design: columns (ACI 318-19)'])]]],
          ['Steel Frame Design (AISC 360-16)…', () => OS.Tables.view(['Steel design: frames (AISC 360-16)'])], ['Steel Moment Connections (AISC 358-16: RBS, WUF-W)…', () => OS.Tables.view(['Steel moment connections (AISC 358-16)'])], ['Select Design Combinations…', () => OS.Tables.open()], '-', ['#Structure checks'], ['Story Drift Check (cases & combinations)…', () => OS.Tables.view(['Drift check: all cases & combinations'])], ['Soft Story Check (SNI 1726 Table 13)…', () => OS.Tables.view(['Story stiffness & soft story check'])],
          ['Torsional Irregularity Check…', () => OS.Tables.view(['Torsional irregularity (max / average drift)'])], ['Strong Column – Weak Beam (ACI 318-19 §18.7.3.2)…', () => OS.Tables.view(['Strong column – weak beam'])], '-',
          ['ASCE 41 Performance Point (pushover)…', () => D.performancePoint()]]],
        ['Options', [['Display Units…', () => OS.Tables.unitsDialog(), 'Ctrl+U'], ['Dark / Light Mode', () => { OS.setTheme(OS.theme === 'dark' ? 'light' : 'dark'); }], ['Graphics', [['Colour by Section / Type', () => { this.viewer.opts.colorBy = this.viewer.opts.colorBy === 'kind' ? 'section' : 'kind'; this.viewer.dirty = true; }], ['Extruded Sections', () => { this.viewer.opts.extrude = !this.viewer.opts.extrude; this.viewer.dirty = true; }], ['Section Labels', () => { this.viewer.opts.labels = !this.viewer.opts.labels; this.viewer.dirty = true; }]]], '-',
          ['Computer: Processes & Threads…', () => D.analysisOptions()], '-', ['Show Start Page', () => OS.Splash.show()], ['Show Model Explorer', () => this.toggleLeft(), 'Ctrl+L'], ['Show Properties / Results Panel', () => this.toggleRight(), 'Ctrl+Shift+L']]],
        ['Help', [['Quick Guide', () => D.help(), 'F1'], ['User Manual (contents and search)…', () => OS.Manual.dialog()], ['Tutorials (guided lessons)…', () => OS.Tutorial.dialog()], ['Workflow Guide (step by step)…', () => OS.Wizard.open(), 'Shift+Ctrl+G'], ['Verification Benchmarks (closed-form)…', () => OS.Bench.dialog()], ['Keyboard Shortcuts…', () => OS.Ctx.shortcuts(), '?'], ['Start Screen…', () => OS.Splash.show()], '-', ['About OpenSees Studio…', () => D.about()]]],
      ];
    },
    buildMenus() {
      const bar = $('#menubar'); bar.innerHTML = '';
      this.menuDef().forEach(([name, items]) => {
        const fill = (dd, items) => items.forEach(it => {
          if (it === '-') dd.append(h('hr'));
          else if (it[0].startsWith('#')) dd.append(h('div', { class: 'grp' }, it[0].slice(1)));
          else if (Array.isArray(it[1])) { const sub = h('div', { class: 'dd sub' }); fill(sub, it[1]); dd.append(h('div', { class: 'hassub' }, h('button', { onclick: e => e.stopPropagation() }, it[0], h('kbd', {}, '▸')), sub)); }
          else dd.append(h('button', { onclick: (e) => { e.stopPropagation(); bar.querySelectorAll('.menu.open').forEach(m => m.classList.remove('open')); it[1](); } }, it[0], it[2] ? h('kbd', {}, it[2]) : null));
        });
        const dd = h('div', { class: 'dd' }); fill(dd, items);
        const m = h('div', { class: 'menu' }, h('button', { onclick: (e) => { e.stopPropagation(); const o = m.classList.contains('open'); bar.querySelectorAll('.menu.open').forEach(x => x.classList.remove('open')); if (!o) m.classList.add('open'); }, onmouseenter: () => { if (bar.querySelector('.menu.open') && !m.classList.contains('open')) { bar.querySelectorAll('.menu.open').forEach(x => x.classList.remove('open')); m.classList.add('open'); } } }, name), dd);
        bar.append(m);
      });
    },
    buildToolbar() {
      const tb = $('#toolbar'); tb.innerHTML = '';
      const btn = (k, title, fn, id, label) => h('button', { class: 'tb', title, id: id || null, onclick: fn, html: ico(k) + (label ? `<span class="lb">${label}</span>` : '') });
      const vsel = (id, lab, fn) => h('label', { class: 'vsel' }, lab, h('select', { id, onchange: e => fn(e.target.value) }));
      tb.append(
        btn('undo', 'Undo (Ctrl+Z)', () => this.doUndo(), null, 'Undo'), btn('redo', 'Redo (Ctrl+Y)', () => this.doRedo(), null, 'Redo'), h('span', { class: 'sep' }),
        btn('select', 'Select (Esc)', () => this.setTool('select'), 't_select', 'Select'), btn('col', 'Draw column', () => this.setTool('drawColumn'), 't_drawColumn', 'Column'), btn('beam', 'Draw beam', () => this.setTool('drawBeam'), 't_drawBeam', 'Beam'),
        btn('brace', 'Draw brace', () => this.setTool('drawBrace'), 't_drawBrace', 'Brace'), btn('slab', 'Draw slab (click inside a grid bay, or polygon points)', () => this.setTool('drawSlab'), 't_drawSlab', 'Slab'), btn('wall', 'Draw wall (2 points in plan / 4 points)', () => this.setTool('drawWall'), 't_drawWall', 'Wall'),
        btn('hole', 'Draw opening in a slab / wall', () => this.setTool('drawOpening'), 't_drawOpening', 'Opening'), btn('link', 'Draw 2-joint link', () => this.setTool('drawLink'), 't_drawLink', 'Link'),
        h('label', { class: 'vsel' }, 'Section', h('select', { id: 'tbSec', title: 'Section used by the draw tools', onchange: (e) => this.setCurSec(e.target.value) })),
        h('label', { class: 'vsel', title: 'Story scope: drawing and selection in plan view act on this story only, on all stories, or on the similar stories (Define › Stories & Grids › Similar to)' }, 'Stories', h('select', { id: 'tbScope', onchange: (e) => OS.Sel.setScope(e.target.value) }, h('option', { value: 'one' }, 'One story'), h('option', { value: 'all' }, 'All stories'), h('option', { value: 'similar' }, 'Similar stories'))),
        h('span', { class: 'sep' }),
        btn('sup', 'Assign supports', () => OS.Dlg.assignRestraint(), null, 'Support'), btn('load', 'Assign loads to the selected joints / frames / areas', () => OS.Dlg.assignLoad(), null, 'Load'), btn('grid', 'Edit grid lines & stories', () => OS.Dlg.storiesGrids(), null, 'Grids'),
        h('span', { class: 'sep' }),
        btn('d3', '3D view', () => this.viewer.setView('3D'), 'v3d', '3D'),
        vsel('vsPlan', 'Plan @ story', v => this.viewer.setView('Plan', +v)), btn('up', 'Story above', () => this.stepStory(1), null, 'Up'), btn('dn', 'Story below', () => this.stepStory(-1), null, 'Down'),
        vsel('vsElev', 'Elevation @ grid', v => { const [ax, id] = v.split('|'); const g = this.M.grids[ax].find(x => String(x.id) === id); if (g) this.viewer.setView('Elev', { axis: ax, c: g.c, id: g.id }); }),
        h('span', { class: 'sep' }),
        btn('orbit', 'Orbit with the left mouse button (3D)', () => this.setNav('orbit'), 'nav_orbit', 'Orbit'), btn('pan', 'Pan with the left mouse button', () => this.setNav('pan'), 'nav_pan', 'Pan'), btn('zoom', 'Zoom by dragging up/down', () => this.setNav('zoom'), 'nav_zoom', 'Zoom'),
        btn('zin', 'Zoom in', () => this.viewer.zoomBy(1.25), null, 'In'), btn('zout', 'Zoom out', () => this.viewer.zoomBy(0.8), null, 'Out'),
        h('label', { class: 'vsel' }, 'View', h('select', { id: 'vsPreset', onchange: e => { if (e.target.value) this.viewer.preset(e.target.value); e.target.value = ''; } }, ...[['', '3D presets…'], ['iso', 'Isometric'], ['top', 'Top (XY)'], ['front', 'Front (XZ)'], ['side', 'Side (YZ)']].map(([v, l]) => h('option', { value: v }, l)))),
        btn('snap', 'Snap options', (e) => OS.Edit.snapMenu(e.currentTarget), 'tbSnap', 'Snap'),
        btn('fit', 'Zoom to fit', () => this.viewer.fit(), null, 'Fit'), btn('ext', 'Show extruded sections', () => { this.viewer.opts.extrude = !this.viewer.opts.extrude; this.viewer.dirty = true; }, null, 'Solid'),
        btn('run', 'Run analysis — F5', () => OS.Dlg.runDialog(), 'tbRun', 'Run'),
      );
      this.updateToolbar();
    },
    setNav(k) { this.viewer.nav = this.viewer.nav === k ? null : k; if (this.viewer.nav) this.setTool('select'); this.updateToolbar(); this.toast(this.viewer.nav ? `Left mouse: ${this.viewer.nav} (click again or Esc to stop)` : 'Navigation off', 1500); },
    updateToolbar() {
      document.querySelectorAll('#toolbar .tb').forEach(b => b.classList.remove('on'));
      if (this.viewer && this.viewer.nav) { const nb = $('#nav_' + this.viewer.nav); nb && nb.classList.add('on'); }
      if (this.viewer && this.viewer.snapOpt && this.viewer.snapOpt.ortho && $('#tbSnap')) $('#tbSnap').classList.add('on');
      const tb = $('#t_' + this.tool); tb && tb.classList.add('on');
      const vt = this.viewer ? this.viewer.view.type : '3D'; const vb = { '3D': '#v3d', Plan: '#vplan', Elev: '#velev' }[vt]; vb && $(vb) && $(vb).classList.add('on');
      const vp = $('#vsPlan'), ve = $('#vsElev'), V_ = this.viewer && this.viewer.view;
      if (vp) { vp.innerHTML = ''; vp.append(h('option', { value: '' }, '—')); this.M.stories.map((st, i) => [st, i]).reverse().forEach(([st, i]) => vp.append(h('option', { value: i }, `${st.name} (${st.elev.toFixed(2)} m)`))); vp.value = V_ && V_.type === 'Plan' ? String(V_.story ?? '') : ''; }
      if (ve) { ve.innerHTML = ''; ve.append(h('option', { value: '' }, '—')); ['x', 'y'].forEach(ax => (this.M.grids[ax] || []).forEach(g => ve.append(h('option', { value: ax + '|' + g.id }, `Grid ${g.id} (${ax.toUpperCase()} = ${(+g.c).toFixed(2)})`)))); ve.value = V_ && V_.type === 'Elev' && V_.line ? V_.line.axis + '|' + V_.line.id : ''; }
      const s = $('#tbSec'); if (!s) return; s.innerHTML = '';
      let names = [], cur = null;
      if (['drawColumn', 'drawBeam', 'drawBrace', 'select'].includes(this.tool)) { names = this.M.frameSections.map(x => x.name); cur = this.curFrameSec; }
      else if (this.tool === 'drawOpening') { names = []; }
      else if (this.tool === 'drawSlab') { names = this.M.shellSections.filter(x => x.kind === 'Slab').map(x => x.name); cur = this.curShellSec; }
      else if (this.tool === 'drawWall') { names = this.M.shellSections.filter(x => x.kind === 'Wall').map(x => x.name); cur = this.curWallSec; }
      else if (this.tool === 'drawLink') { names = this.M.links.map(x => x.name); cur = this.curLink; }
      names.forEach(n => s.append(h('option', { value: n }, n)));
      if (cur && names.includes(cur)) s.value = cur; else if (names.length) this.setCurSec(names[0], true);
      s.style.display = (this.tool === 'select' || this.tool === 'drawOpening') ? 'none' : '';
    },
    setCurSec(v, quiet) {
      if (['drawColumn', 'drawBeam', 'drawBrace'].includes(this.tool)) this.curFrameSec = v;
      else if (this.tool === 'drawSlab') this.curShellSec = v;
      else if (this.tool === 'drawWall') this.curWallSec = v;
      else if (this.tool === 'drawLink') this.curLink = v;
      if (!quiet) this.toast('Section: ' + v);
    },
    setTool(t) {
      if (this.mode === 'post') this.setMode('model');
      this.tool = t; this.drawPts = []; this.viewer.rubber = null; this.viewer.snap = null; this.viewer.poly = null;
      if (t === 'drawSlab' && this.viewer.view.type === '3D') this.toast('Tip: use a Plan view and click inside a grid bay', 3000);
      if ((t === 'drawColumn' || t === 'drawWall') && this.viewer.view.type === '3D') this.toast('Tip: columns and walls are easiest to draw in a Plan view', 3000);
      this.updateToolbar(); this.refreshProps(); this.viewer.dirty = true;
    },
    setMode(m) {
      const nr = $('#noresults'); nr && nr.remove();
      if (m === 'analysis') { if (this.mode === 'post') this.setMode('model'); ['model', 'analysis', 'post'].forEach(k => $('#tab_' + k) && $('#tab_' + k).classList.toggle('on', k === 'analysis')); OS.Dlg.runDialog(); return; }
      ['model', 'analysis', 'post'].forEach(k => $('#tab_' + k) && $('#tab_' + k).classList.toggle('on', k === m));
      if (m === 'post' && !this.R) { // post-processing without results: say so in the view instead of opening the run window
        if (this.mode === 'post') { this.mode = 'model'; OS.Post.exit(); }
        $('#vpwrap').append(h('div', { id: 'noresults' }, h('b', {}, 'No analysis results yet'),
          h('div', {}, 'Run the analysis first, or import a results file (*_results.json).'),
          h('div', { class: 'btns' }, h('button', { class: 'btn pri', onclick: () => this.setMode('analysis') }, '▶ Run analysis…'), h('button', { class: 'btn', onclick: () => this.pickFile('.json', txt => this.openFile(txt)) }, 'Import results…'), h('button', { class: 'btn', onclick: () => this.setMode('model') }, 'Back to modelling'))));
        return;
      }
      this.mode = m; $('#mModel').classList.toggle('on', m === 'model'); $('#mPost').classList.toggle('on', m === 'post');
      if (m === 'post') { this.tool = 'select'; OS.Post.enter(); } else { OS.Post.exit(); }
      this.layoutPanels();
      this.updateToolbar(); this.refreshProps(); this.viewer.dirty = true;
    },
    stepStory(d) {
      const v = this.viewer.view;
      if (v.type !== 'Plan') return this.viewer.setView('Plan', this.M.stories.length - 1);
      const k = Math.max(0, Math.min(this.M.stories.length - 1, v.story + d)); this.viewer.setView('Plan', k);
    },
    onViewChange() {
      try { this.updateToolbar(); } catch (e) { /* toolbar not ready */ }
      const v = this.viewer.view, M = this.M;
      $('#vptitle').textContent = v.type === '3D' ? '3D View' : v.type === 'Plan' ? `Plan — ${M.stories[v.story]?.name} (Z = ${M.stories[v.story]?.elev.toFixed(2)} m)` : `Elevation — Grid ${v.line.id} (${v.line.axis === 'y' ? 'Y' : 'X'} = ${v.line.c.toFixed(2)} m)`;
      this.updateToolbar();
    },
    // ---------- refresh ----------
    refreshAll() {
      $('#fname').textContent = '— ' + this.M.name;
      for (const s of this.M.stories) { if (!s.name) s.name = 'S'; }
      if (this.viewer.view.type === 'Plan' && this.viewer.view.story >= this.M.stories.length) this.viewer.view.story = this.M.stories.length - 1;
      this.buildTree(); this.updateToolbar(); this.refreshProps(); this.onViewChange(); this.viewer.dirty = true;
      $('#stInfo').textContent = `${this.M.nodes.length} joints · ${this.M.frames.length} frames · ${this.M.areas.length} areas · ${this.M.stories.length - 1} stories`;
    },
    refreshSel() { this.refreshProps(); this.viewer.dirty = true; },
    buildTree() {
      const M = this.M, t = $('#tree'), D = OS.Dlg; t.innerHTML = '';
      const sec = (txt) => t.append(h('div', { class: 'sec' }, txt));
      const it = (txt, fn, done, cnt) => t.append(h('div', { class: 'it', onclick: fn }, h('span', {}, txt), h('span', {}, cnt != null ? h('span', { class: 'cnt' }, cnt) : null, done ? h('span', { class: 'ok' }, '✓') : null)));
      const sub = (txt, fn) => t.append(h('div', { class: 'sub', onclick: fn }, txt));
      sec('Model');
      it('General data', () => D.analysisOptions(), true);
      it('Grids & stories', () => D.storiesGrids(), M.grids.x.length + M.grids.y.length > 0, `${M.grids.x.length}×${M.grids.y.length}`);
      M.stories.slice().reverse().forEach(s_ => sub(`▸ ${s_.name}  ${s_.elev.toFixed(2)} m`, () => this.viewer.setView('Plan', M.stories.indexOf(s_))));
      sec('Properties');
      { const nU = M.materials.filter(x => x.type === 'Uniaxial').length, nM = M.materials.length - nU;
        it('Materials', () => D.materials(), nM > 0, nM); it('Hinges, springs & dampers', () => D.uniaxial(), nU > 0, nU); }
      it('Frame sections', () => D.frameSections(), M.frameSections.length > 0, M.frameSections.length);
      it('Shell sections', () => D.shellSections(), M.shellSections.length > 0, M.shellSections.length);
      it('Links / springs', () => D.links(), M.links.length > 0, M.links.length);
      it('Section database', () => D.database(), true);
      it('Show tables (model & results)', () => OS.Tables.open(), true);
      sec('Topology');
      it('Joints', () => D.dbTables('Joint'), M.nodes.length > 0, M.nodes.length);
      it('Frames', () => D.dbTables('Frame (assignment)'), M.frames.length > 0, M.frames.length);
      it('Areas', () => D.dbTables('Area (assignment)'), M.areas.length > 0, M.areas.length);
      it('Diaphragms', () => D.diaphragms(), (M.diaphragms || []).length > 0);
      sec('Loads & supports');
      it('Supports', () => D.assignRestraint(), M.nodes.some(n => n.restraint.some(v => v) || n.spring));
      it('Load patterns', () => D.patterns(), M.patterns.length > 0, M.patterns.length);
      it('Loads', () => D.dbTables('Frame Loads'), M.loads.frame.length + M.loads.area.length + M.loads.nodal.length > 0, M.loads.frame.length + M.loads.area.length + M.loads.nodal.length);
      it('Functions (RS / TH)', () => D.functions(), M.functions.length > 0, M.functions.length);
      it('Mass source', () => D.massSource(), true);
      sec('Analysis');
      it('Load cases', () => D.cases(), M.cases.length > 0, M.cases.length);
      it('Load combinations', () => D.combos(), M.combos.length > 0, M.combos.length);
      it('Run analysis', () => D.runDialog(), !!this.R);
      if (this.R) { sec('Results'); Object.keys(this.R.cases).forEach(k => sub('▸ ' + k, () => { this.setMode('post'); OS.Post.setCase(k); })); }
    },
    selObjs() {
      const M = this.M, s = this.sel;
      return { nodes: M.nodes.filter(n => s.has(n.id)), frames: M.frames.filter(f => s.has(f.id)), areas: M.areas.filter(a => s.has(a.id)), links: M.linkEls.filter(l => s.has(l.id)) };
    },
    refreshProps() {
      const P = $('#props'); if (!P) return;
      $('#stSel').textContent = this.sel.size ? `${this.sel.size} selected` : 'Nothing selected';
      if (this.mode === 'post') { $('#rtitle').textContent = 'Analysis Results'; OS.Post.panel(P); return; }
      $('#rtitle').textContent = 'Properties'; P.innerHTML = '';
      const so = this.selObjs(), M = this.M, D = OS.Dlg;
      if (this.tool !== 'select') { P.append(this.toolHelp()); }
      if (!this.sel.size) {
        if (this.tool === 'select') P.append(h('div', { class: 'muted small', html: 'Click an object to select it (Shift adds). A left→right box selects objects inside; right→left selects objects crossed.<br><br>Double-click an object to edit it.' }));
        P.append(h('h4', {}, 'Model Summary'), this.summaryTable());
        return;
      }
      const sum = h('div', { class: 'chips' });
      [['Joint', so.nodes.length], ['Frame', so.frames.length], ['Area', so.areas.length], ['Link', so.links.length]].forEach(([k, v]) => v && sum.append(h('span', { class: 'chip' }, `${k}: ${v}`)));
      P.append(sum);
      if (so.frames.length === 1 && this.sel.size === 1) P.append(this.frameProps(so.frames[0]));
      else if (so.nodes.length === 1 && this.sel.size === 1) P.append(this.nodeProps(so.nodes[0]));
      else if (so.areas.length === 1 && this.sel.size === 1) P.append(this.areaProps(so.areas[0]));
      else {
        P.append(OS.Edit.quickAssign());
        P.append(h('h4', {}, 'More assignments'));
        const b = h('div', { class: 'btns' });
        if (so.frames.length) b.append(h('button', { class: 'btn', onclick: () => D.assignFrameSection() }, 'Frame Section'), h('button', { class: 'btn', onclick: () => D.assignReleases() }, 'Release'), h('button', { class: 'btn', onclick: () => D.assignFrameLoad() }, 'Frame Loads'));
        if (so.areas.length) b.append(h('button', { class: 'btn', onclick: () => D.assignShellSection() }, 'Shell Section'), h('button', { class: 'btn', onclick: () => D.assignAreaLoad() }, 'Area Load'));
        if (so.nodes.length) b.append(h('button', { class: 'btn', onclick: () => D.assignRestraint() }, 'Restraint'), h('button', { class: 'btn', onclick: () => D.assignSpring() }, 'Spring'), h('button', { class: 'btn', onclick: () => D.assignNodalLoad() }, 'Joint Load'));
        P.append(b);
      }
      P.append(h('div', { class: 'btns' }, h('button', { class: 'btn dan', onclick: () => this.deleteSel() }, 'Delete Selected')));
    },
    toolHelp() {
      const t = { drawColumn: 'Click a grid point to create a column from the story below up to this story. Easiest in a Plan view.', drawBeam: 'Click a start point, then an end point. Drawing continues; right-click or Esc to stop.', drawBrace: 'Click two points on different levels (an Elevation view works best).', drawSlab: 'Click the corner points (triangle, trapezoid, L shape, any polygon), then close with the first point / right-click / Enter. Quick draw: in Plan, click inside a grid bay.', drawOpening: 'Click the corner points of the opening inside a slab/wall, then close it. Openings are subtracted when meshing and distributing loads.', drawWall: 'In a Plan view: click two points and the wall spans from the story below to this story. In an Elevation: click inside a bay.', drawLink: 'Click two points to create a 2-joint link/spring.' }[this.tool];
      return h('div', { class: 'note' }, h('b', {}, 'Draw tool active. '), t || '', h('br'), h('span', { class: 'small muted' }, 'Tick "All stories" to draw on every story at once.'));
    },
    summaryTable() {
      const A = this.M, tb = h('table', { class: 't' });
      const rows = [['Stories', A.stories.length - 1], ['Joint', A.nodes.length], ['Column', A.frames.filter(f => f.kind === 'Column').length], ['Beam', A.frames.filter(f => f.kind === 'Beam').length], ['Braces', A.frames.filter(f => f.kind === 'Brace').length], ['Slabs', A.areas.filter(a => a.kind === 'Slab').length], ['Walls', A.areas.filter(a => a.kind === 'Wall').length], ['Link/Spring', A.linkEls.length + A.nodes.filter(n => n.spring).length], ['Load case', A.cases.length], ['Combinations', A.combos.length]];
      rows.forEach(r => tb.append(h('tr', {}, h('td', {}, r[0]), h('td', {}, String(r[1])))));
      return tb;
    },
    row(label, input) { return h('div', { class: 'row' }, h('label', {}, label), input); },
    sel_(opts, val, on) { const s = h('select', { onchange: (e) => on(e.target.value) }); opts.forEach(o => s.append(h('option', { value: o }, o))); s.value = val; return s; },
    num(val, on, step) { return h('input', { type: 'number', value: val, step: step || 'any', onchange: (e) => on(parseFloat(e.target.value)) }); },
    frameProps(f) {
      const M = this.M, a = OS.nodeById(M, f.i), b = OS.nodeById(M, f.j), L = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
      const box = h('div');
      box.append(h('h4', {}, 'Frame'),
        this.row('Section', this.sel_(M.frameSections.map(s => s.name), f.sec, v => { this.snapshot(); f.sec = v; this.changed(); })),
        this.row('Type', this.sel_(['Column', 'Beam', 'Brace'], f.kind, v => { this.snapshot(); f.kind = v; this.changed(); })),
        this.row('Local angle (°)', this.num(f.angle || 0, v => { this.snapshot(); f.angle = v || 0; this.changed(); })),
        this.row('Length', h('span', {}, L.toFixed(3) + ' m')),
        this.row('Joint I', h('span', { class: 'small' }, `(${a.x}, ${a.y}, ${a.z})`)), this.row('Joint J', h('span', { class: 'small' }, `(${b.x}, ${b.y}, ${b.z})`)));
      const rel = h('table', { class: 't' }, h('tr', {}, h('th', {}, 'Release'), h('th', {}, 'M2'), h('th', {}, 'M3'), h('th', {}, 'T')));
      ['i', 'j'].forEach(end => rel.append(h('tr', {}, h('td', {}, 'End ' + end.toUpperCase()), ...[0, 1, 2].map(k => h('td', { style: { textAlign: 'center' } }, h('input', { type: 'checkbox', checked: !!f.rel[end][k], onchange: (e) => { this.snapshot(); f.rel[end][k] = e.target.checked ? 1 : 0; this.changed(); } }))))));
      box.append(rel);
      const loads = M.loads.frame.filter(l => l.frame === f.id);
      box.append(h('h4', {}, 'Frame loads'));
      if (!loads.length) box.append(h('div', { class: 'muted small' }, 'None'));
      loads.forEach(l => box.append(h('div', { class: 'small' }, `${l.pat}: ${l.w} kN/m (${l.dir}) `, h('a', { href: '#', onclick: (e) => { e.preventDefault(); this.snapshot(); M.loads.frame.splice(M.loads.frame.indexOf(l), 1); this.changed(); } }, 'delete'))));
      box.append(h('div', { class: 'btns' }, h('button', { class: 'btn', onclick: () => OS.Dlg.assignFrameLoad() }, '+ Load'), h('button', { class: 'btn', onclick: () => OS.Dlg.frameSections(f.sec) }, 'Edit section')));
      return box;
    },
    nodeProps(n) {
      const M = this.M, box = h('div');
      box.append(h('h4', {}, 'Joint'), this.row('Coordinates', h('span', {}, `(${n.x}, ${n.y}, ${n.z})`)));
      const rs = h('div', { class: 'small' });
      ['UX', 'UY', 'UZ', 'RX', 'RY', 'RZ'].forEach((d, k) => rs.append(h('label', { style: { marginRight: '6px' } }, h('input', { type: 'checkbox', checked: !!n.restraint[k], onchange: (e) => { this.snapshot(); n.restraint[k] = e.target.checked ? 1 : 0; this.changed(); } }), ' ' + d)));
      box.append(this.row('Restraint', rs));
      box.append(this.row('Spring', this.sel_(['(none)', ...M.links.map(l => l.name)], n.spring || '(none)', v => { this.snapshot(); n.spring = v === '(none)' ? null : v; this.changed(); })));
      const loads = M.loads.nodal.filter(l => l.node === n.id);
      box.append(h('h4', {}, 'Joint loads'));
      if (!loads.length) box.append(h('div', { class: 'muted small' }, 'None'));
      loads.forEach(l => box.append(h('div', { class: 'small' }, `${l.pat}: [${l.F.join(', ')}] `, h('a', { href: '#', onclick: (e) => { e.preventDefault(); this.snapshot(); M.loads.nodal.splice(M.loads.nodal.indexOf(l), 1); this.changed(); } }, 'delete'))));
      box.append(h('div', { class: 'btns' }, h('button', { class: 'btn', onclick: () => OS.Dlg.assignNodalLoad() }, '+ Joint Load')));
      return box;
    },
    areaProps(a) {
      const M = this.M, box = h('div');
      if (a.kind === 'Opening') { const P0 = a.nodes.map(id => OS.nodeById(M, id)).map(n => [n.x, n.y, n.z]); box.append(h('h4', {}, 'Bukaan (Opening)'), this.row('Area', h('span', {}, OS.Geo.area3(P0).toFixed(2) + ' m²')), h('div', { class: 'small muted' }, 'Subtracted from coplanar slabs/walls when meshing and distributing loads.')); return box; }
      const opts = M.shellSections.filter(s => s.kind === a.kind).map(s => s.name);
      box.append(h('h4', {}, a.kind === 'Wall' ? 'Wall (Shell)' : 'Slab (Shell)'),
        this.row('Section', this.sel_(opts.length ? opts : M.shellSections.map(s => s.name), a.sec, v => { this.snapshot(); a.sec = v; this.changed(); })));
      const P = a.nodes.map(id => OS.nodeById(M, id)).map(n => [n.x, n.y, n.z]);
      box.append(this.row('Area', h('span', {}, OS.Geo.area3(P).toFixed(2) + ' m²')), this.row('Sides', h('span', {}, String(P.length))));
      const loads = M.loads.area.filter(l => l.area === a.id);
      box.append(h('h4', {}, 'Area loads'));
      if (!loads.length) box.append(h('div', { class: 'muted small' }, 'None'));
      loads.forEach(l => box.append(h('div', { class: 'small' }, `${l.pat}: ${l.q} kN/m² `, h('a', { href: '#', onclick: (e) => { e.preventDefault(); this.snapshot(); M.loads.area.splice(M.loads.area.indexOf(l), 1); this.changed(); } }, 'delete'))));
      box.append(h('div', { class: 'btns' }, h('button', { class: 'btn', onclick: () => OS.Dlg.assignAreaLoad() }, '+ Area Load'), h('button', { class: 'btn', onclick: () => OS.Dlg.shellSections(a.sec) }, 'Edit section')));
      return box;
    },
    // ---------- viewport callbacks ----------
    onMouse(x, y) {
      const v = this.viewer, s = v.snap; let t = '';
      if (s) t = `Snap ${s.kind}: (${s.p.map(q => q.toFixed(2)).join(', ')})`;
      $('#stXY').textContent = t;
    },
    onHover(hv, cx, cy) {
      const tip = $('#tip');
      if (this.mode === 'post') return OS.Post.hover(hv, cx, cy);
      if (!hv) { tip.style.display = 'none'; return; }
      const o = hv.o; let t = '';
      if (hv.t === 'frame') t = `${o.kind} · ${o.sec}`; else if (hv.t === 'area') t = `${o.kind} · ${o.sec}`; else if (hv.t === 'node') t = `Joint (${o.x}, ${o.y}, ${o.z})${o.restraint.some(v => v) ? ' · support' : ''}`; else t = `Link · ${o.prop}`;
      tip.textContent = t; tip.style.display = 'block'; tip.style.left = (cx + 14) + 'px'; tip.style.top = (cy + 10) + 'px';
    },
    onPick(p, add) {
      if (this.mode === 'post') { OS.Post.onPick(p); return; }
      OS.Sel.remember(); if (!add) this.sel.clear();
      const plan = this.viewer.view.type === 'Plan', grp = p ? (plan ? OS.Sel.expand([p.o.id]) : [p.o.id]) : [];
      if (p) { if (this.sel.has(p.o.id) && add) grp.forEach(i => this.sel.delete(i)); else grp.forEach(i => this.sel.add(i)); }
      this.refreshSel(); if (grp.length > 1) this.toast(`${grp.length} objects (${OS.Sel.scope === 'all' ? 'all stories' : 'similar stories'})`, 1500);
    },
    onBoxSelect(ids, add) { OS.Sel.remember(); if (!add) this.sel.clear(); (this.viewer.view.type === 'Plan' ? OS.Sel.expand(ids) : ids).forEach(i => this.sel.add(i)); this.refreshSel(); },
    onDblClick(hv) { if (!hv || this.mode === 'post') return; if (hv.t === 'frame') OS.Dlg.frameSections(hv.o.sec); else if (hv.t === 'area') OS.Dlg.shellSections(hv.o.sec); else if (hv.t === 'node') { this.sel.clear(); this.sel.add(hv.o.id); OS.Dlg.assignRestraint(); } },
    onRightClick(hit, cx, cy) { if (this.tool.startsWith('draw')) { if (this.viewer.poly && this.drawPts.length >= 3) return this.finishPoly(); this.drawPts = []; this.viewer.rubber = null; this.viewer.poly = null; this.viewer.dirty = true; return; } if (cx != null && OS.Ctx) OS.Ctx.open(hit, cx, cy); },
    selectAll() { this.M.nodes.forEach(n => this.sel.add(n.id)); this.M.frames.forEach(n => this.sel.add(n.id)); this.M.areas.forEach(n => this.sel.add(n.id)); this.M.linkEls.forEach(n => this.sel.add(n.id)); this.refreshSel(); },
    deleteSel() {
      if (!this.sel.size) return this.toast('Select objects first');
      this.snapshot(); const s = this.sel, M = this.M;
      M.frames = M.frames.filter(f => !s.has(f.id)); M.areas = M.areas.filter(a => !s.has(a.id)); M.linkEls = M.linkEls.filter(l => !s.has(l.id));
      const delNodes = new Set(M.nodes.filter(n => s.has(n.id)).map(n => n.id));
      if (delNodes.size) {
        M.frames = M.frames.filter(f => !delNodes.has(f.i) && !delNodes.has(f.j)); M.areas = M.areas.filter(a => !a.nodes.some(n => delNodes.has(n)));
        M.linkEls = M.linkEls.filter(l => !delNodes.has(l.i) && !delNodes.has(l.j)); M.loads.nodal = M.loads.nodal.filter(l => !delNodes.has(l.node));
        M.nodes.forEach(n => { if (delNodes.has(n.id)) { n.restraint = [0, 0, 0, 0, 0, 0]; n.spring = null; } });
      }
      OS.cleanOrphans(M); this.sel.clear(); this.changed(); this.toast('Objects deleted');
    },
    // ---------- drawing ----------
    storyIdx(z) { return this.M.stories.findIndex(s => Math.abs(s.elev - z) < 1e-3); },
    targetStories(k) { return OS.Sel.targetStories(k); },
    unproject2D(x, y) {
      const v = this.viewer, c = v.cam; const sx = (x - v.W / 2 - c.ox) / c.scale, sy = (v.H / 2 + c.oy - y) / c.scale;
      if (v.view.type === 'Plan') return [c.tx + sx, c.ty + sy, this.M.stories[v.view.story].elev];
      if (v.view.type === 'Elev') { const L = v.view.line; return L.axis === 'y' ? [c.tx + sx, L.c, c.tz + sy] : [L.c, c.ty + sx, c.tz + sy]; }
      return null;
    },
    cellAt(p, axis) { // find grid cell containing point along two axes
      const M = this.M;
      const span = (list, v) => { const cs = list.map(g => g.c).sort((a, b) => a - b); for (let i = 0; i < cs.length - 1; i++) if (v >= cs[i] && v <= cs[i + 1]) return [cs[i], cs[i + 1]]; return null; };
      if (axis === 'plan') { const sx = span(M.grids.x, p[0]), sy = span(M.grids.y, p[1]); return sx && sy ? { x: sx, y: sy } : null; }
      const st = M.stories.map(s => ({ c: s.elev })); const sz = span(st, p[2]);
      if (axis === 'elevY') { const sx = span(M.grids.x, p[0]); return sx && sz ? { a: sx, z: sz } : null; }
      const sy = span(M.grids.y, p[1]); return sy && sz ? { a: sy, z: sz } : null;
    },
    onDrawClick(s, x, y) {
      const M = this.M, t = this.tool, v = this.viewer;
      const N = (p) => OS.getNode(M, +p[0].toFixed(4), +p[1].toFixed(4), +p[2].toFixed(4));
      if (t === 'drawColumn') {
        if (!s) return this.toast('Click exactly on a grid point / joint');
        const k = this.storyIdx(s.p[2]); if (k <= 0) return this.toast('Pick a point on a story level (not Base)');
        this.snapshot(); this.targetStories(k).forEach(kk => { const zb = M.stories[kk - 1].elev, zt = M.stories[kk].elev; const nb = N([s.p[0], s.p[1], zb]); if (kk === 1 && !nb.restraint.some(v => v) && !nb.spring) { nb.restraint = [1, 1, 1, 1, 1, 1]; this.toast('Column bases at Base are fixed automatically (change via Assign › Restraints)', 3000); } OS.addFrame(M, nb, N([s.p[0], s.p[1], zt]), this.curFrameSec, 'Column'); });
        return this.changed();
      }
      if (t === 'drawBeam' || t === 'drawBrace' || t === 'drawLink') {
        if (!s) return this.toast('Click exactly on a grid point / joint');
        if (!this.drawPts.length) { this.drawPts = [s.p]; v.rubber = s.p; return; }
        const a = this.drawPts[0], b = s.p; if (OS.V.len(OS.V.sub(a, b)) < 1e-6) return;
        this.snapshot();
        if (t === 'drawLink') { const na = N(a), nb = N(b); M.linkEls.push({ id: OS.uid('l'), i: na.id, j: nb.id, prop: this.curLink }); this.drawPts = []; v.rubber = null; return this.changed(); }
        const kind = t === 'drawBrace' ? 'Brace' : OS.guessKind({ x: a[0], y: a[1], z: a[2] }, { x: b[0], y: b[1], z: b[2] });
        const ka = this.storyIdx(a[2]), kb = this.storyIdx(b[2]);
        if (this.allStories && ka >= 0 && kb >= 0) {
          const dk = kb - ka; this.targetStories(Math.max(ka, kb)).forEach(kk => { const k1 = kk - Math.max(0, dk), k2 = k1 + dk; if (k1 < 0 || k2 < 0 || k1 >= M.stories.length || k2 >= M.stories.length) return; if (kind !== 'Brace' && k1 === 0) return; OS.addFrame(M, N([a[0], a[1], M.stories[k1].elev]), N([b[0], b[1], M.stories[k2].elev]), this.curFrameSec, kind); });
        } else OS.addFrame(M, N(a), N(b), this.curFrameSec, kind);
        this.drawPts = t === 'drawBeam' ? [b] : []; v.rubber = t === 'drawBeam' ? b : null; return this.changed();
      }
      if (t === 'drawSlab' || t === 'drawOpening') {
        const p2 = this.unproject2D(x, y);
        if (s && s.kind !== 'mid') return this.addPolyPoint(s.p, t === 'drawSlab' ? 'Slab' : 'Opening');
        if (this.drawPts.length) return this.toast('Click on grid points/joints. Right-click or Enter closes the polygon');
        if (!p2) return this.toast('Use a Plan/Elevation view for quick draw, or click the corner points');
        if (v.view.type === 'Elev' && t === 'drawOpening') return this.toast('Click the opening corners (snaps to joints/grid)');
        if (v.view.type !== 'Plan') return this.toast('Quick slab drawing works only in a Plan view');
        const c = this.cellAt(p2, 'plan'); if (!c) return this.toast('Click inside a grid bay');
        const k = v.view.story; if (k <= 0) return this.toast('Choose a story above Base');
        if (t === 'drawOpening') return this.toast('Opening: click its corner points');
        this.snapshot(); this.targetStories(k).forEach(kk => { const z = M.stories[kk].elev; OS.addArea(M, [N([c.x[0], c.y[0], z]), N([c.x[1], c.y[0], z]), N([c.x[1], c.y[1], z]), N([c.x[0], c.y[1], z])], this.curShellSec, 'Slab'); });
        return this.changed();
      }
      if (t === 'drawWall') {
        if (v.view.type === 'Elev') {
          if (s && s.kind !== 'mid') return this.addPolyPoint(s.p, 'Wall');
          if (this.drawPts.length) return this.toast('Click joints/grid points, then right-click or Enter to close');
          const p2 = this.unproject2D(x, y), L = v.view.line; const c = this.cellAt(p2, L.axis === 'y' ? 'elevY' : 'elevX'); if (!c) return this.toast('Click inside a story grid bay');
          const P = (aa, z) => L.axis === 'y' ? [aa, L.c, z] : [L.c, aa, z];
          this.snapshot(); OS.addArea(M, [N(P(c.a[0], c.z[0])), N(P(c.a[1], c.z[0])), N(P(c.a[1], c.z[1])), N(P(c.a[0], c.z[1]))], this.curWallSec, 'Wall'); return this.changed();
        }
        if (!s) return this.toast('Click exactly on a grid point / joint');
        if (!this.drawPts.length) { this.drawPts = [s.p]; v.rubber = s.p; return; }
        const a = this.drawPts[0], b = s.p; this.drawPts = [b]; v.rubber = b;
        const k = this.storyIdx(a[2]); if (k <= 0 || Math.abs(a[2] - b[2]) > 1e-6) return this.toast('Both points must be on the same story (above Base)');
        this.snapshot(); this.targetStories(k).forEach(kk => { const zb = M.stories[kk - 1].elev, zt = M.stories[kk].elev; const na = N([a[0], a[1], zb]), nb = N([b[0], b[1], zb]); if (kk === 1) [na, nb].forEach(n => { if (!n.restraint.some(v => v) && !n.spring) n.restraint = [1, 1, 1, 1, 1, 1]; }); OS.addArea(M, [na, nb, N([b[0], b[1], zt]), N([a[0], a[1], zt])], this.curWallSec, 'Wall'); });
        return this.changed();
      }
    },
    addPolyPoint(p, kind) {
      const v = this.viewer; const pts = this.drawPts;
      if (pts.length >= 3 && OS.V.len(OS.V.sub(pts[0], p)) < 1e-6) return this.finishPoly(kind);
      if (pts.some(q => OS.V.len(OS.V.sub(q, p)) < 1e-6)) return;
      pts.push(p); v.poly = pts; v.dirty = true; this.polyKind = kind;
      this.toast(`Point ${pts.length}. Click the first point / right-click / Enter to close`);
    },
    finishPoly(kind) {
      kind = kind || this.polyKind; const pts = this.drawPts, M = this.M, v = this.viewer;
      if (pts.length < 3) { this.toast('At least 3 points are needed'); return; }
      if (OS.Geo.planarity(pts) > 0.01) { this.toast('Points are not coplanar'); return; }
      const N = (p) => OS.getNode(M, +p[0].toFixed(4), +p[1].toFixed(4), +p[2].toFixed(4));
      this.snapshot();
      const sec = kind === 'Slab' ? this.curShellSec : kind === 'Wall' ? this.curWallSec : null;
      const zs = pts.map(p => p[2]), flat = Math.max(...zs) - Math.min(...zs) < 1e-6, k = this.storyIdx(zs[0]);
      if (kind === 'Slab' && flat && k > 0 && this.allStories) this.targetStories(k).forEach(kk => { const dz = M.stories[kk].elev - zs[0]; OS.addArea(M, pts.map(p => N([p[0], p[1], p[2] + dz])), sec, kind); });
      else OS.addArea(M, pts.map(N), sec, kind);
      this.drawPts = []; v.poly = null; v.rubber = null; this.changed();
      this.toast(kind === 'Opening' ? 'Opening created (subtracted from coplanar slabs/walls)' : `${pts.length}-sided area created`);
    },
    key(e) {
      if (e.target.matches('input,textarea,select,[contenteditable="true"]')) return;
      const k = e.key.toLowerCase();
      if (e.ctrlKey && k === 'z') { e.preventDefault(); this.doUndo(); }
      else if (e.ctrlKey && k === 'y') { e.preventDefault(); this.doRedo(); }
      else if (e.ctrlKey && !e.shiftKey && k === 's') { e.preventDefault(); this.saveFile(); }
      else if (e.ctrlKey && e.shiftKey && k === 's') { e.preventDefault(); this.saveAs(); }
      else if (e.ctrlKey && e.shiftKey && k === 'a') { e.preventDefault(); OS.Sel.showAll(); }
      else if (e.ctrlKey && e.shiftKey && k === 'g') { e.preventDefault(); OS.Wizard.open(); }
      else if (e.ctrlKey && k === 't') { e.preventDefault(); OS.Tables.open(); }
      else if (e.ctrlKey && k === 'a') { e.preventDefault(); OS.Sel.remember(); this.selectAll(); }
      else if (e.ctrlKey && k === 'c') { e.preventDefault(); OS.Edit.copy(); }
      else if (e.ctrlKey && k === 'v') { e.preventDefault(); OS.Edit.paste(); }
      else if (e.ctrlKey && k === 'd') { e.preventDefault(); OS.Edit.replicate(); }
      else if (e.ctrlKey && k === 'm') { e.preventDefault(); OS.Edit.move(); }
      else if (e.ctrlKey && k === 'e') { e.preventDefault(); OS.Dlg.dbTables(); }
      else if (e.ctrlKey && k === 'l') { e.preventDefault(); if (e.shiftKey) this.toggleRight(); else this.toggleLeft(); }
      else if (e.ctrlKey && k === 'k') { e.preventDefault(); OS.Sel.invert(); }
      else if (e.ctrlKey && e.shiftKey && k === 'j') { e.preventDefault(); OS.Sel.showSelectedOnly(); }
      else if (e.ctrlKey && k === 'j') { e.preventDefault(); OS.Sel.previous(); }
      else if (e.ctrlKey && k === 'q') { e.preventDefault(); OS.Sel.clear(); }
      else if (e.ctrlKey && k === 'r') { e.preventDefault(); OS.Dlg.replicate(); }
      else if (e.ctrlKey && k === 'u') { e.preventDefault(); OS.Tables.unitsDialog(); }
      else if (e.ctrlKey && k === 'w') { e.preventDefault(); this.displayOptions(); }
      else if (e.ctrlKey && k === 'o') { e.preventDefault(); this.openFile(); }
      else if (e.ctrlKey && e.shiftKey && k === 'f') { e.preventDefault(); OS.Local.openRuns(); }
      else if (e.ctrlKey && e.shiftKey && k === 'v') { e.preventDefault(); this.viewer.dirty = true; }
      else if (e.ctrlKey && e.shiftKey && (k === 'f1' || k === 'f2' || k === 'f3')) { e.preventDefault(); if (k === 'f1') OS.Dlg.pickPlan(); else if (k === 'f2') OS.Dlg.pickElev(); else this.viewer.setView('3D'); }
      else if (e.shiftKey && k === 'f2') { e.preventDefault(); this.viewer.zoomBy(1.25); }
      else if (e.shiftKey && k === 'f3') { e.preventDefault(); this.viewer.zoomBy(0.8); }
      else if (k === 'f1') { e.preventDefault(); OS.Dlg.help(); }
      else if (k === 'f3') { e.preventDefault(); this.viewer.fit(); }
      else if (k === 'f4') { e.preventDefault(); this.setMode('model'); }
      else if (k === 'f6') { e.preventDefault(); this.setMode('post'); }
      else if (k === 'f10') { e.preventDefault(); this.setNav('pan'); }
      else if (k === 'f8') { e.preventDefault(); this.viewer.snapOpt.ortho = !this.viewer.snapOpt.ortho; this.updateToolbar(); this.toast('Ortho ' + (this.viewer.snapOpt.ortho ? 'on' : 'off'), 1200); }
      else if (e.ctrlKey && k === 'n') { e.preventDefault(); OS.Dlg.newModel(); }
      else if (k === 'enter' && this.viewer.poly && this.drawPts.length >= 3) this.finishPoly();
      else if (k === 'escape') { if (this.viewer.nav) { this.viewer.nav = null; this.updateToolbar(); } else if ($('#modal').classList.contains('show')) OS.Dlg.close(); else if (this.tool !== 'select') this.setTool('select'); else { this.sel.clear(); this.refreshSel(); } }
      else if (k === 'delete') this.deleteSel();
      else if (k === 'f5') { e.preventDefault(); OS.Dlg.runDialog(); }
      else if (!e.ctrlKey && !e.altKey && !e.metaKey && k === 'z') { e.preventDefault(); OS.Ctx.zoomSel(); }
      else if (!e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey && k === 'h') { e.preventDefault(); OS.Sel.hideSelected(); }
      else if (!e.ctrlKey && !e.altKey && !e.metaKey && e.key === '?') { e.preventDefault(); OS.Ctx.shortcuts(); }
      else if (k === 'pageup') this.stepStory(1); else if (k === 'pagedown') this.stepStory(-1);
    },
    // ---------- files ----------
    download(name, data, type) {
      if (this.dl) {
        let fn = name; if (!/\.(txt|json|md|csv|png|html|svg)$/i.test(fn)) fn += '.txt';
        this.dl.save({ filename: fn, data }).then(() => this.toast('Saved: ' + fn), (e) => { if (e && e.code === 'declined') return; this.toast('Cannot save files here (' + (e && e.code) + '). Use the Copy button.', 4500); });
        return;
      }
      const b = data instanceof Blob ? data : new Blob([data], { type: type || 'application/octet-stream' }); const a = h('a', { href: URL.createObjectURL(b), download: name }); document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500); },
    saveFile() { this.download((this.M.name || 'model') + '.oss.json', JSON.stringify(this.M, null, 1), 'application/json'); this.toast('Model saved (download)'); if (OS.Versions) OS.Versions.capture(this.M, 'save').catch(() => {}); },
    pickFile(accept, cb) { const i = h('input', { type: 'file', accept, style: { display: 'none' }, onchange: () => { const f = i.files[0]; if (!f) return; const r = new FileReader(); r.onload = () => cb(r.result, f.name); r.readAsText(f); i.remove(); } }); document.body.append(i); i.click(); },
    saveAs() {
      const D = OS.Dlg, o = { name: this.M.name || 'model' };
      D.open('Save As', D.form(o, [['name', 'Model name (file name)', 'text']]), [h('button', { class: 'btn', onclick: () => D.close() }, 'Cancel'), h('button', { class: 'btn pri', onclick: () => { this.M.name = String(o.name || 'model').trim() || 'model'; D.close(); this.saveFile(); this.refreshTitle && this.refreshTitle(); } }, 'Save')]);
    },
    capturePicture() { try { this.viewer.draw(); const url = this.viewer.cv.toDataURL('image/png'); const a = document.createElement('a'); a.href = url; a.download = (this.M.name || 'model').replace(/\W+/g, '_') + '_view.png'; document.body.append(a); a.click(); a.remove(); } catch (e) { OS.say('Could not capture the view: ' + e.message); } },
    projectInfo() {
      const D = OS.Dlg, inf = this.M.info = this.M.info || {}; const o = Object.assign({ name: this.M.name || '', project: '', client: '', engineer: '', company: '', location: '', notes: '' }, inf, { name: this.M.name || '' });
      D.open('Project Information', D.form(o, [['name', 'Model name', 'text'], ['project', 'Project', 'text'], ['client', 'Client', 'text'], ['engineer', 'Engineer', 'text'], ['company', 'Company', 'text'], ['location', 'Location', 'text'], ['notes', 'Notes / comments', 'textE']]),
        [h('button', { class: 'btn', onclick: () => D.cancel() }, 'Cancel'), h('button', { class: 'btn pri', onclick: () => { this.pushUndo && this.pushUndo(); this.M.name = o.name || this.M.name; Object.assign(this.M.info, o); delete this.M.info.name; D.close(); } }, 'OK')]);
    },
    displayOptions() {
      const D = OS.Dlg, v = this.viewer.opts, o = { labels: v.labels ? 'yes' : 'no', extrude: v.extrude ? 'yes' : 'no', colorBy: v.colorBy, supports: v.supports ? 'yes' : 'no', grid: v.grid ? 'yes' : 'no', axes: v.axes ? 'yes' : 'no', showDist: v.showDist ? 'yes' : 'no' };
      const yn = ['yes', 'no'];
      D.open('Set Display Options', D.form(o, [['labels', 'Section labels', 'select', yn], ['extrude', 'Extruded sections (solid)', 'select', yn], ['colorBy', 'Colour objects by', 'select', ['kind', 'section']], ['supports', 'Supports', 'select', yn], ['grid', 'Grid lines', 'select', yn], ['axes', 'Global axes', 'select', yn], ['showDist', 'Slab load distribution', 'select', yn]]),
        [h('button', { class: 'btn', onclick: () => D.close() }, 'Cancel'), h('button', { class: 'btn pri', onclick: () => { ['labels', 'extrude', 'supports', 'grid', 'axes', 'showDist'].forEach(k => { v[k] = o[k] === 'yes'; }); v.colorBy = o.colorBy; this.viewer.dirty = true; D.close(); } }, 'OK')]);
    },
    analysisMessages(full) {
      const D = OS.Dlg, R = this.R; if (!R) return OS.say('No analysis results loaded (Analyze › Run Analysis, or Merge / Open Analysis Results).');
      const rows = Object.entries(R.cases).map(([k, c]) => [k, c.caseType || '', c.ok ? 'OK' : c.partial ? 'PARTIAL' : 'FAILED', c.msg || '', c.time ?? '']);
      const tb = h('table', { class: 't' }, h('tr', {}, ...['Case', 'Type', 'Status', 'Message', 'Time (s)'].map(x => h('th', {}, x))), ...rows.map(r => h('tr', {}, ...r.map(x => h('td', {}, String(x))))));
      const log = h('pre', { style: { maxHeight: '45vh', overflow: 'auto', fontSize: '11px', background: 'var(--bg2, #f4f6f9)', padding: '6px' } }, (R.log || []).join('\n'));
      D.open(full ? 'Last Analysis Run Log' : 'Analysis Messages', h('div', {}, h('div', { class: 'small muted' }, `${(R.meta || {}).name || ''} · ${(R.meta || {}).date || ''} · OpenSees ${(R.meta || {}).opensees || ''} · run time ${(R.meta || {}).runtime || ''} s`), OS.Diag ? OS.Diag.failBlock(this.M, R) : null, tb, full ? log : (R.log || []).filter(l => /!|warn|fail|error|not conver/i.test(l)).length ? h('pre', { style: { maxHeight: '30vh', overflow: 'auto', fontSize: '11px' } }, (R.log || []).filter(l => /!|warn|fail|error|not conver/i.test(l)).join('\n')) : h('div', { class: 'small' }, 'No warnings in the log.')),
        [h('button', { class: 'btn', onclick: () => D.copyText((R.log || []).join('\n')) }, 'Copy log'), h('button', { class: 'btn pri', onclick: () => D.close() }, 'Close')], '900px');
    },
    openFile() {
      this.pickFile('.json', (txt) => {
        try { const o = JSON.parse(txt); if (o.format === 'opensees-studio-results') return this.loadResults(o); this.replaceModel(OS.migrate(o)); this.toast('Model opened: ' + (this.M.name || '')); }
        catch (e) { OS.say('Invalid file: ' + e.message); }
      });
    },
    importResults() { this.pickFile('.json', (txt) => { try { this.loadResults(OS.parseResults ? OS.parseResults(txt) : JSON.parse(txt)); } catch (e) { OS.say('Invalid results file: ' + e.message); } }); },
    loadResults(o, stay) {
      if (o.format !== 'opensees-studio-results') return OS.say('This is not an OpenSees Studio results file (*_results.json).');
      this.R = o; OS.Post.load(o); this.buildTree(); if (!stay) this.setMode('post'); else if (this.mode === 'post') { OS.Post.exit(); this.mode = 'model'; this.setMode('post'); } this.toast('Results loaded: ' + Object.keys(o.cases).length + ' case(s)');
    },
    // replace the whole model (File › Open, templates, examples, import): leave post-processing, drop old results,
    // close editors, reset the views — otherwise the old results stay on screen
    // left panel in post-processing: Model Explorer or Charts (chosen with the tabs; never switches by itself)
    setLeftTab(t) {
      this.leftTab = t; const L = $('#left'), dk = $('#dock'), post = this.mode === 'post';
      let tb = $('#lefttabs');
      if (post && !tb) { tb = h('div', { id: 'lefttabs' }, h('button', { id: 'ltExp', onclick: () => this.setLeftTab('explorer') }, 'Model Explorer'), h('button', { id: 'ltCh', onclick: () => this.setLeftTab('charts') }, 'Charts')); L.prepend(tb); }
      if (tb) { $('#ltExp').classList.toggle('on', t !== 'charts'); $('#ltCh').classList.toggle('on', t === 'charts'); }
      if (post && t === 'charts') { L.append(dk); $('#main').classList.add('post'); $('#tree').style.display = 'none'; }
      else { if (dk.parentElement !== $('#center')) $('#center').append(dk); $('#main').classList.remove('post'); $('#tree').style.display = ''; }
      this.layoutPanels(); if (post && OS.Post.renderDock) setTimeout(() => OS.Post.renderDock(), 40);
    },
    dirtyAll() { this.viewer.dirty = true; ((OS.Post && OS.Post.views) || []).forEach(v => { v.dirty = true; }); },
    // side panels: hidden = gone completely; View menu (or Ctrl+E / Ctrl+Shift+E) brings them back
    layoutPanels() {
      const mn = $('#main'), L = this.showLeft !== false, R = this.showRight !== false;
      mn.style.gridTemplateColumns = [L ? (this.mode === 'post' && this.leftTab === 'charts' ? 'auto' : '250px') : null, 'minmax(0,1fr)', R ? '280px' : null].filter(Boolean).join(' '); // hidden panels leave the grid
      $('#left').style.display = L ? '' : 'none'; $('#right').style.display = R ? '' : 'none';
      setTimeout(() => { this.viewer.resize(); ((OS.Post && OS.Post.views) || []).forEach(v => v.resize()); this.dirtyAll(); if (this.mode === 'post' && OS.Post.renderDock) OS.Post.renderDock(); }, 30);
    },
    toggleLeft(show) { this.showLeft = show === undefined ? this.showLeft === false : show; this.layoutPanels(); this.toast(this.showLeft ? 'Model explorer shown' : 'Model explorer hidden — View › Model Explorer to show it again', 2500); },
    toggleRight(show) { this.showRight = show === undefined ? this.showRight === false : show; this.layoutPanels(); this.toast(this.showRight ? 'Properties panel shown' : 'Properties panel hidden — View › Properties Panel to show it again', 2500); },
    replaceModel(M2) {
      this.snapshot();
      if (this.mode === 'post') this.setMode('model');
      if (OS.Dlg && OS.Dlg.close) { $('#modal').classList.remove('show'); $('#modal').innerHTML = ''; }
      this.M = M2; this.sel.clear(); this.R = null;
      if (OS.Post) { OS.Post.R = null; OS.Post.cache = {}; OS.Post.charts = []; OS.Post.st && (OS.Post.st.step = -1); }
      this.refreshAll(); this.viewer.setView('3D'); this.viewer.fit(); this.dirtyAll && this.dirtyAll();
    },
    loadExample(kind) {
      this.replaceModel(kind === 'core' ? OS.templateModel({ nx: 3, ny: 3, ns: 4, walls: 'core', name: 'Example-4-Story-Building' }) : kind === 'portal' ? OS.examplePortal() : OS.exampleIsolated());
    },
  };

  // migration / defaults for older files
  OS.migrate = (o) => {
    const d = OS.newEmptyModel();
    for (const k of Object.keys(d)) if (o[k] == null) o[k] = d[k];
    o.loads = Object.assign({ nodal: [], frame: [], area: [] }, o.loads);
    o.settings = Object.assign(d.settings, o.settings);
    o.nodes.forEach(n => { n.restraint = n.restraint || [0, 0, 0, 0, 0, 0]; });
    o.frames.forEach(f => { f.rel = f.rel || { i: [0, 0, 0], j: [0, 0, 0] }; f.angle = f.angle || 0; });
    return o;
  };

  // Example: 1-bay 2-story 3D RC portal frame for NLTHA practice (fiber columns & beams)
  OS.examplePortal = () => {
    const M = OS.templateModel({ nx: 1, ny: 1, dx: 5, dy: 4, ns: 2, h1: 3.2, h: 3.2, slab: 'SlabMembrane', walls: 'none', name: 'Portal-3D-NLTHA' });
    M.frameSections.find(s => s.name === 'B300x500').behavior = 'Fiber';
    M.cases = [
      { name: 'GRAV', type: 'NonlinearStatic', loads: [{ pat: 'Dead', sf: 1 }, { pat: 'SIDL', sf: 1 }, { pat: 'Live', sf: 0.3 }], steps: 10 },
      { name: 'MODAL', type: 'Modal', nModes: 6 },
      { name: 'PUSH-X', type: 'Pushover', prev: 'GRAV', dir: 'X', pattern: 'Triangular', target: 0.03, steps: 300 },
      { name: 'NLTHA-X', type: 'TimeHistory', prev: 'GRAV', func: 'GM-Demo', dir: 'X', scale: 1.5, dt: 0.01, steps: 1000, damping: 0.05 },
    ];
    M.combos = [];
    return M;
  };
  OS.exampleIsolated = () => {
    const M = OS.templateModel({ nx: 2, ny: 2, ns: 3, walls: 'none', name: 'Base-Isolation-3-Story' });
    const base = M.nodes.filter(n => Math.abs(n.z) < 1e-6);
    base.forEach(n => { n.restraint = [0, 0, 0, 1, 1, 1]; n.spring = 'IsolatorBilinear'; });
    // beam grid right above the isolators (base level) so the isolation plane moves as one
    const xs = M.grids.x.map(g => g.c), ys = M.grids.y.map(g => g.c);
    for (let j = 0; j < ys.length; j++) for (let i = 0; i < xs.length - 1; i++) OS.addFrame(M, OS.getNode(M, xs[i], ys[j], 0), OS.getNode(M, xs[i + 1], ys[j], 0), 'B300x500', 'Beam');
    for (let i = 0; i < xs.length; i++) for (let j = 0; j < ys.length - 1; j++) OS.addFrame(M, OS.getNode(M, xs[i], ys[j], 0), OS.getNode(M, xs[i], ys[j + 1], 0), 'B300x500', 'Beam');
    M.cases = [{ name: 'GRAV', type: 'NonlinearStatic', loads: [{ pat: 'Dead', sf: 1 }, { pat: 'SIDL', sf: 1 }], steps: 5 }, { name: 'MODAL', type: 'Modal', nModes: 9 },
      { name: 'NLTHA-X', type: 'TimeHistory', prev: 'GRAV', func: 'GM-Demo', dir: 'X', scale: 1.0, dt: 0.01, steps: 1000, damping: 0.05 }];
    M.combos = [];
    return M;
  };

  OS.App = App;
})(window);
