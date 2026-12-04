/* OpenSees Studio — U2: workflow guide. Seven steps from geometry to report, each with a status computed from the model and the
   results (done / attention / to do), a one-line reason and buttons that open the right dialog. Help › Workflow Guide, or Ctrl+Shift+G. */
(function (G) {
  const OS = G.OS;
  const W = OS.Wizard = {};

  // status of each step: { key, title, state: 'done' | 'warn' | 'todo', detail, act: [[label, fn]] }
  W.steps = (M, R) => {
    const D = OS.Dlg, A = OS.App, out = [], n = (a) => (a || []).length;
    const push = (key, title, state, detail, act) => out.push({ key, title, state, detail, act: act || [] });
    // 1 geometry
    { const st = n(M.stories), fr = n(M.frames), ar = n(M.areas);
      push('geometry', 'Geometry: stories, grids, members', st > 1 && (fr + ar) > 0 ? 'done' : 'todo', st > 1 ? `${st - 1} stories above the base · ${fr} frames · ${ar} areas` : 'Define the stories and grids, then draw columns, beams and slabs (or start from a template).',
        [['Stories & grids…', () => D.storiesGrids()], ['New model / template…', () => D.newModel()]]); }
    // 2 materials & sections
    { const used = new Set(M.frames.map(f => f.sec)), miss = [...used].filter(s => !M.frameSections.some(x => x.name === s)), usedA = new Set(M.areas.filter(a => a.kind !== 'Opening').map(a => a.sec)), missA = [...usedA].filter(s => !M.shellSections.some(x => x.name === s));
      const bad = miss.concat(missA); push('sections', 'Materials & sections', !n(M.materials) || !n(M.frameSections) ? 'todo' : bad.length ? 'warn' : 'done',
        bad.length ? `Sections used but not defined: ${bad.join(', ')}` : `${n(M.materials)} materials · ${n(M.frameSections)} frame sections · ${n(M.shellSections)} shell sections`,
        [['Materials…', () => D.materials()], ['Frame sections…', () => D.frameSections()], ['Shell sections…', () => D.shellSections()]]); }
    // 3 supports & diaphragms
    { const sup = M.nodes.filter(x => (x.restraint || []).some(v => v) || x.spring).length, dia = Object.keys(M.diaphragms || {}).filter(k => M.diaphragms[k]).length;
      push('supports', 'Supports & diaphragms', sup ? 'done' : 'todo', sup ? `${sup} supported joints · ${dia} rigid diaphragms` : 'Select the base joints and assign restraints.', [['Restraints…', () => D.assignRestraint()], ['Diaphragms…', () => D.diaphragms()]]); }
    // 4 gravity loads & mass
    { const nl = n(M.loads.frame) + n(M.loads.area) + n(M.loads.nodal), sw = M.patterns.some(p => +p.sw > 0), live = M.patterns.some(p => /Live/.test(p.type) && (M.loads.area.concat(M.loads.frame, M.loads.nodal)).some(l => l.pat === p.name));
      push('loads', 'Gravity loads & mass source', !sw && !nl ? 'todo' : !live ? 'warn' : 'done', `${sw ? 'self-weight on' : 'no self-weight'} · ${nl} loads${live ? '' : ' · no live load assigned'}`,
        [['Load patterns…', () => D.patterns()], ['Assign loads…', () => D.assignLoad()], ['Mass source…', () => D.massSource()]]); }
    // 5 seismic
    { const sz = (M.settings || {}).seismic, rs = M.functions.some(f => f.type === 'RS'), auto = M.patterns.some(p => p.type === 'Quake' && p.auto), rsc = M.cases.some(c => c.type === 'ResponseSpectrum'), th = M.cases.some(c => c.type === 'TimeHistory');
      const ok = sz && sz.SDS && (auto || rsc || th);
      push('seismic', 'Seismic: spectrum, loads, combinations', ok && n(M.combos) ? 'done' : sz || rs ? 'warn' : 'todo',
        [sz && sz.SDS ? `SDS ${sz.SDS}, SD1 ${sz.SD1}${sz.KDS ? ', KDS ' + sz.KDS : ''}${sz.system ? ', ' + sz.system : ''}` : 'no seismic design data', auto ? 'equivalent static on' : null, rsc ? 'response spectrum case' : null, th ? 'time history case' : null, `${n(M.combos)} combinations`].filter(Boolean).join(' · '),
        [['Spectrum from site…', () => { let f = M.functions.find(x => x.type === 'RS'); if (!f) { f = { name: 'RS-SNI', type: 'RS', SDS: 0.8, SD1: 0.5, TL: 6 }; M.functions.push(f); } D.siteSpectrum(f); }], ['Seismic data & combinations…', () => OS.ComboGen.dialog()], ['Auto seismic loads…', () => D.autoSeismic()]]); }
    // 6 analysis
    { const cs = R ? Object.values(R.cases) : [], fail = cs.filter(c => c.ok === false).length;
      push('analysis', 'Analysis', !R ? 'todo' : fail ? 'warn' : 'done', !R ? `${n(M.cases)} load cases defined — run the analysis.` : `${cs.length} cases in the results${fail ? ` · ${fail} failed (see the messages)` : ' · all converged'}`,
        [['Check model…', () => D.checkModel()], ['Run…', () => D.runDialog()], ['Analysis messages…', () => A.analysisMessages && A.analysisMessages()]]); }
    // 7 design checks
    { let txt = 'Needs results of the linear cases / combinations.', state = 'todo';
      if (R && OS.Design) { const DS = OS.Design, cnt = (fn) => { try { const t = fn(R); if (!t || !t.rows) return [0, 0]; const k = t.head.indexOf('Check'); return [t.rows.length, t.rows.filter(r => /NOT/.test(r[k])).length]; } catch (e) { return [0, 0]; } };
        const b = cnt(DS.concreteBeams), c = cnt(DS.concreteColumns), s = cnt(DS.steelFrames), tot = b[0] + c[0] + s[0], bad = b[1] + c[1] + s[1];
        if (tot) { state = bad ? 'warn' : 'done'; txt = `${tot} members checked (ACI 318-19 / AISC 360-16) · ${bad ? bad + ' NOT OK' : 'all OK'}`; } else txt = 'No RC or steel member to check.'; }
      push('design', 'Design checks', state, txt, [['Concrete beams & columns…', () => OS.Tables.view(['Concrete design: beams (ACI 318-19)', 'Concrete design: columns (ACI 318-19)'])], ['Steel frames…', () => OS.Tables.view(['Steel design: frames (AISC 360-16)'])], ['Drift check…', () => OS.Tables.view(['Drift check: all cases & combinations'])]]); }
    // 8 report
    push('report', 'Report', R ? 'done' : 'todo', R ? 'Results are loaded: the structural report can be created.' : 'Available after the analysis.', [['Structural report…', () => OS.Report.dialog()], ['Analysis report (HTML)…', () => OS.PostX.report()]]);
    return out;
  };

  W.open = () => {
    const h = OS.h, D = OS.Dlg, A = OS.App, box = h('div');
    const ICON = { done: ['✓', '#2b8a3e'], warn: ['!', '#e67700'], todo: ['○', '#868e96'] };
    const draw = () => {
      box.innerHTML = ''; const st = W.steps(A.M, A.R), nd = st.filter(s => s.state === 'done').length;
      box.append(h('div', { style: { margin: '0 0 8px' } }, h('b', {}, `${nd} of ${st.length} steps done`), h('div', { style: { height: '6px', background: '#e9ecef', borderRadius: '3px', marginTop: '4px' } }, h('div', { style: { width: `${100 * nd / st.length}%`, height: '6px', background: '#2b8a3e', borderRadius: '3px' } }))));
      const next = st.find(s => s.state !== 'done');
      st.forEach((s, i) => {
        const [ic, col] = ICON[s.state];
        box.append(h('div', { style: { display: 'grid', gridTemplateColumns: '34px 1fr', gap: '8px', padding: '8px', margin: '4px 0', border: '1px solid ' + (s === next ? '#1663c7' : 'var(--line)'), borderRadius: '6px', background: s === next ? 'rgba(22,99,199,0.05)' : '' } },
          h('div', { style: { width: '28px', height: '28px', borderRadius: '14px', border: `2px solid ${col}`, color: col, fontWeight: 'bold', display: 'flex', alignItems: 'center', justifyContent: 'center' } }, ic),
          h('div', {}, h('div', {}, h('b', {}, `${i + 1}. ${s.title}`), s === next ? h('span', { class: 'small', style: { color: '#1663c7', marginLeft: '8px' } }, 'next step') : ''), h('div', { class: 'small muted' }, s.detail),
            h('div', { class: 'btns', style: { marginTop: '4px' } }, ...s.act.map(([t, fn]) => h('button', { class: 'btn', onclick: () => { W._back = true; fn(); } }, t))))));
      });
    };
    draw();
    D.open('Workflow Guide — from geometry to report', h('div', {}, h('div', { class: 'small muted', style: { marginBottom: '6px' } }, 'The status of each step is read from the model and the results. A button opens the matching dialog; open this guide again (Help › Workflow Guide, Ctrl+Shift+G) to see the updated status.'), box),
      [h('button', { class: 'btn', onclick: draw }, 'Refresh'), h('button', { class: 'btn pri', onclick: () => D.close() }, 'Close')], '720px');
  };
})(window);
