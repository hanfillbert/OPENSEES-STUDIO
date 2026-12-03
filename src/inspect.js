/* OpenSees Studio — Command Inspector: the OpenSees commands that the runner gives for this model (from the runner itself,
   `--build-only`, so the list is exactly what OpenSees receives), filtered to the selected objects with everything they
   depend on (nodes, transformation, integration, section, materials), with the meaning of each argument.
   Units: kN, m, s, mass t. Raw uniaxial materials in kN/m²; concrete / steel defined in MPa are wrapped in Multiplier ×1000. */
(function (G) {
  const OS = G.OS, h = OS.h;
  const I = OS.Inspect = {};
  const DOC = 'https://openseespydoc.readthedocs.io/en/latest/search.html?q=';

  // argument names (OpenSeesPy documentation order); key = command or command:type
  const ARGS = {
    model: ['builder', '-ndm', 'ndm (dimensions)', '-ndf', 'ndf (DOF per node)'],
    node: ['nodeTag', 'x (m)', 'y (m)', 'z (m)'],
    fix: ['nodeTag', 'ux (1 = fixed)', 'uy', 'uz', 'rx', 'ry', 'rz'],
    mass: ['nodeTag', 'mx (t)', 'my (t)', 'mz (t)', 'mrx (t·m²)', 'mry', 'mrz'],
    rigidDiaphragm: ['perpDirn (3 = floor ⟂ Z)', 'rNodeTag (retained / master)', 'cNodeTags… (constrained)'],
    geomTransf: ['transfType', 'transfTag', 'vecxz_X', 'vecxz_Y', 'vecxz_Z (vector in the local x–z plane)', '-jntOffset', 'dXi (m, rigid offset at end i, global)', 'dYi', 'dZi', 'dXj (m, rigid offset at end j)', 'dYj', 'dZj'],
    'beamIntegration:Lobatto': ['type', 'integrationTag', 'secTag', 'N (integration points)'],
    'beamIntegration:HingeRadau': ['type', 'integrationTag', 'secTagI', 'lpI (m, plastic hinge length)', 'secTagJ', 'lpJ (m)', 'secTagInterior (elastic)'],
    'element:forceBeamColumn': ['eleType', 'eleTag', 'iNode', 'jNode', 'transfTag', 'integrationTag', '-iter', 'maxIter (element iterations)', 'tol'],
    'element:dispBeamColumn': ['eleType', 'eleTag', 'iNode', 'jNode', 'transfTag', 'integrationTag'],
    'element:elasticBeamColumn': ['eleType', 'eleTag', 'iNode', 'jNode', 'A (m²)', 'E (kN/m²)', 'G (kN/m²)', 'J (m⁴)', 'Iy (m⁴)', 'Iz (m⁴)', 'transfTag'],
    'element:Truss': ['eleType', 'eleTag', 'iNode', 'jNode', 'A (m²)', 'matTag'],
    'element:corotTruss': ['eleType', 'eleTag', 'iNode', 'jNode', 'A (m²)', 'matTag'],
    'element:zeroLength': ['eleType', 'eleTag', 'iNode', 'jNode', '-mat', 'matTags…', '-dir', 'dirs… (1–3 translation, 4–6 rotation, local)'],
    'element:twoNodeLink': ['eleType', 'eleTag', 'iNode', 'jNode', '-mat', 'matTags…', '-dir', 'dirs…'],
    'section:Fiber': ['secType', 'secTag', '-GJ', 'GJ (kN·m², torsional stiffness)'],
    'section:Elastic': ['secType', 'secTag', 'E (kN/m²)', 'A (m²)', 'Iz (m⁴)', 'Iy (m⁴)', 'G (kN/m²)', 'J (m⁴)'],
    'section:ElasticMembranePlateSection': ['secType', 'secTag', 'E (kN/m²)', 'nu', 'h (m, thickness)', 'rho (t/m³)'],
    'section:LayeredShell': ['secType', 'secTag', 'nLayers', 'matTag1', 'thickness1 (m)', '… (nD material, thickness) per layer'],
    'patch:rect': ['type', 'matTag', 'numSubdivY', 'numSubdivZ', 'yI (m)', 'zI (m)', 'yJ (m)', 'zJ (m)'],
    'patch:circ': ['type', 'matTag', 'numSubdivCirc', 'numSubdivRad', 'yCenter (m)', 'zCenter (m)', 'intRad (m)', 'extRad (m)', 'startAng (°)', 'endAng (°)'],
    fiber: ['yLoc (m)', 'zLoc (m)', 'A (m²)', 'matTag'],
    'uniaxialMaterial:Elastic': ['matType', 'matTag', 'E'],
    'uniaxialMaterial:ElasticPP': ['matType', 'matTag', 'E', 'epsyP', 'epsyN', 'eps0'],
    'uniaxialMaterial:Steel01': ['matType', 'matTag', 'Fy', 'E0', 'b (hardening ratio)'],
    'uniaxialMaterial:Steel02': ['matType', 'matTag', 'Fy', 'E0', 'b (hardening ratio)', 'R0', 'cR1', 'cR2', 'a1', 'a2', 'a3', 'a4'],
    'uniaxialMaterial:Concrete01': ['matType', 'matTag', 'fpc (−)', 'epsc0 (−)', 'fpcu (−)', 'epsU (−)'],
    'uniaxialMaterial:Concrete02': ['matType', 'matTag', 'fpc (−)', 'epsc0 (−)', 'fpcu (−)', 'epsU (−)', 'lambda', 'ft', 'Ets'],
    'uniaxialMaterial:Concrete04': ['matType', 'matTag', 'fc (−)', 'epsc (−)', 'epscu (−)', 'Ec', 'fct', 'et', 'beta'],
    'uniaxialMaterial:Concrete06': ['matType', 'matTag', 'fc (−)', 'e0 (−)', 'n', 'k', 'alpha1', 'fcr', 'ecr', 'b', 'alpha2'],
    'uniaxialMaterial:ReinforcingSteel': ['matType', 'matTag', 'fy', 'fu', 'Es', 'Esh', 'eps_sh', 'eps_ult'],
    'uniaxialMaterial:Multiplier': ['matType', 'matTag', 'otherTag (wrapped material)', 'multiplier (×1000: MPa → kN/m²)'],
    'uniaxialMaterial:MinMax': ['matType', 'matTag', 'otherTag', '-min', 'minStrain', '-max', 'maxStrain'],
    timeSeries: ['type', 'tsTag', '…'], pattern: ['type', 'patternTag', 'tsTag', '…'],
    load: ['nodeTag', 'Fx (kN)', 'Fy', 'Fz', 'Mx (kN·m)', 'My', 'Mz'],
    eleLoad: ['-ele', 'eleTags…', '-type', '-beamUniform', 'Wy (kN/m)', 'Wz (kN/m)', 'Wx (kN/m)']
  };
  const NOTE = {
    model: '3D model, 6 DOF per node (ux, uy, uz, rx, ry, rz).',
    geomTransf: 'Maps local element forces to global axes. Linear = small displacements; PDelta = P-Δ (geometric stiffness of the axial force); Corotational = large displacements.',
    'section:Fiber': 'The section is the sum of the fibers / patches below (σ–ε of each fiber material). Torsion is elastic (GJ).',
    'element:forceBeamColumn': 'Force-based element: exact equilibrium inside the element, curvature from the sections at the integration points (flexibility method).',
    'element:dispBeamColumn': 'Displacement-based element: linear curvature field; usually needs several elements per member.',
    'beamIntegration:HingeRadau': 'Plastic hinge of length lp at each end with the fiber section, elastic interior (Scott & Fenves 2006).',
    'uniaxialMaterial:Multiplier': 'Stress × multiplier, strain unchanged: the wrapped material is entered in MPa, OpenSees works in kN/m².',
    rigidDiaphragm: 'Floor rigid in its plane: constrained nodes follow the retained node in ux, uy, rz.',
    mass: 'Lumped mass (t = kN·s²/m) at the node.'
  };

  const keyOf = (c) => { const [n, a] = c; return (n === 'element' || n === 'section' || n === 'uniaxialMaterial' || n === 'nDMaterial' || n === 'beamIntegration' || n === 'patch') ? n + ':' + a[0] : n; };
  const fmt = (x) => typeof x === 'string' ? x : (Number.isInteger(x) ? String(x) : String(+x.toPrecision(10)));
  I.py = (c) => `ops.${c[0]}(${c[1].map(x => typeof x === 'string' ? `'${x}'` : fmt(x)).join(', ')})`;
  I.tcl = (c) => [c[0]].concat(c[1].map(fmt)).join(' ');

  // index the model-definition commands by what they define, then collect the commands an object needs
  I.index = (cmds) => {
    const X = { node: {}, fix: {}, mass: {}, transf: {}, integ: {}, sec: {}, uni: {}, nd: {}, ele: {}, dia: [] };
    let cur = null;
    cmds.forEach((c, i) => { const [n, a] = c;
      if (n === 'patch' || n === 'fiber' || n === 'layer') { if (cur) cur.push(i); return; }
      cur = null;
      if (n === 'node') X.node[a[0]] = i; else if (n === 'fix') X.fix[a[0]] = i; else if (n === 'mass') X.mass[a[0]] = i;
      else if (n === 'geomTransf') X.transf[a[1]] = i; else if (n === 'beamIntegration') X.integ[a[1]] = i;
      else if (n === 'section') { X.sec[a[1]] = cur = [i]; } else if (n === 'uniaxialMaterial') X.uni[a[1]] = i; else if (n === 'nDMaterial') X.nd[a[1]] = i;
      else if (n === 'element') X.ele[a[1]] = i; else if (n === 'rigidDiaphragm') X.dia.push(i); });
    return X;
  };
  const nNodes = (tp) => /^Shell.*T$/.test(tp) ? 3 : (/^Shell|ASDShellQ4|MVLEM_3D/.test(tp) ? 4 : 2);
  I.closure = (cmds, X, eleTags, nodeTags) => {
    const out = new Set(), seenU = new Set(), seenS = new Set();
    const uni = (t) => { if (seenU.has(t) || X.uni[t] == null) return; seenU.add(t); const c = cmds[X.uni[t]]; out.add(X.uni[t]);
      if (['Multiplier', 'MinMax', 'Fatigue'].includes(c[1][0])) uni(c[1][2]); };
    const sec = (t) => { if (seenS.has(t) || !X.sec[t]) return; seenS.add(t); X.sec[t].forEach(i => { out.add(i); const [n, a] = cmds[i];
      if (n === 'patch') uni(a[1]); else if (n === 'fiber') uni(a[3]); else if (n === 'layer') uni(a[1]);
      else if (n === 'section' && a[0] === 'LayeredShell') for (let k = 0; k < a[2]; k++) { const nt = a[3 + 2 * k]; if (X.nd[nt] != null) out.add(X.nd[nt]); } }); };
    const node = (t) => ['node', 'fix', 'mass'].forEach(k => { if (X[k][t] != null) out.add(X[k][t]); });
    const flagged = (a, flag) => { const k = a.indexOf(flag); const r = []; if (k < 0) return r; for (let j = k + 1; j < a.length && typeof a[j] !== 'string'; j++) r.push(a[j]); return r; };
    eleTags.forEach(t => { const i = X.ele[t]; if (i == null) return; out.add(i); const a = cmds[i][1], tp = a[0];
      a.slice(2, 2 + nNodes(tp)).forEach(node);
      if (/BeamColumn$/.test(tp)) { const tr = tp === 'elasticBeamColumn' ? a[10] : a[4]; if (X.transf[tr] != null) out.add(X.transf[tr]);
        if (tp !== 'elasticBeamColumn' && X.integ[a[5]] != null) { const ii = X.integ[a[5]]; out.add(ii); const b = cmds[ii][1];
          (b[0] === 'HingeRadau' ? [b[2], b[4], b[6]] : [b[2]]).forEach(sec); } }
      else if (/^Shell|ASDShellQ4/.test(tp)) sec(a[a.length - 1]);
      else if (/Truss$/.test(tp)) uni(a[5]);
      else ['-mat', '-matConcrete', '-matSteel', '-matShear', '-P', '-T', '-My', '-Mz'].forEach(f => flagged(a, f).forEach(uni)); });
    nodeTags.forEach(node);
    const nset = new Set(nodeTags); X.dia.forEach(i => { const a = cmds[i][1]; if (a.slice(1).some(n => nset.has(n))) out.add(i); });
    return [...out].sort((p, q) => p - q);
  };

  // OpenSees tags of the selected objects (frames → element tags of their segments, areas → shell tags, joints by coordinates)
  I.selectedTags = (Mdl, a, sel) => {
    const ele = new Set(), nodes = new Set();
    (a.frames || []).forEach(f => { if (sel.has(f.fid)) ele.add(f.tag); });
    (a.shells || []).forEach(s => { if (sel.has(s.aid)) ele.add(s.tag); });
    (a.links || []).forEach(l => { const id = l.lid || l.id; if (id && sel.has(id)) ele.add(l.tag); });
    (a.mvlem || []).forEach(w => { if (w.aid && sel.has(w.aid)) ele.add(w.tag); });
    const key = (x, y, z) => [x, y, z].map(v => Math.round(v * 1000)).join(',');
    const byXYZ = {}; a.nodes.forEach(([t, x, y, z]) => { (byXYZ[key(x, y, z)] = byXYZ[key(x, y, z)] || []).push(t); });
    Mdl.nodes.forEach(n => { if (sel.has(n.id)) (byXYZ[key(n.x, n.y, n.z)] || []).forEach(t => nodes.add(t)); });
    return { ele: [...ele], nodes: [...nodes] };
  };

  I.explain = (c) => {
    const k = keyOf(c), names = ARGS[k] || ARGS[c[0]], a = c[1];
    const rows = a.map((x, i) => h('tr', {}, h('td', {}, String(i + 1)), h('td', { class: 'mono' }, fmt(x)), h('td', {}, names ? (names[i] || (names[names.length - 1].endsWith('…') ? names[names.length - 1] : '—')) : '—')));
    return h('div', {},
      h('div', { class: 'mono', style: { fontWeight: 600, margin: '4px 0' } }, I.py(c)),
      NOTE[k] || NOTE[c[0]] ? h('div', { class: 'note' }, NOTE[k] || NOTE[c[0]]) : null,
      h('table', { class: 't' }, h('tr', {}, h('th', {}, '#'), h('th', {}, 'Value'), h('th', {}, 'Argument')), ...rows),
      names ? null : h('div', { class: 'small muted' }, 'Argument names for this command are not listed here; see the OpenSees documentation.'),
      h('div', { class: 'small' }, h('a', { href: DOC + encodeURIComponent(c[0] === 'uniaxialMaterial' || c[0] === 'element' || c[0] === 'section' ? a[0] : c[0]), target: '_blank' }, 'OpenSeesPy documentation ↗')));
  };

  I.fetch = async (Mdl) => {
    const res = OS.makePython(Mdl);
    const r = await fetch('/api/commands', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ script: res.py }) });
    if (!r.ok) throw new Error('server ' + r.status);
    const j = await r.json(); if (!j.ok) throw new Error('the runner did not list the commands:\n' + (j.log || ''));
    return { a: res.a, cmds: j.data.cmds, py: j.py, tcl: j.tcl };
  };

  I.dialog = async () => {
    const D = OS.Dlg, App = OS.App, Mdl = App.M;
    if (!(OS.Local && OS.Local.ok)) return D.open('OpenSees Command Inspector', h('div', { class: 'note' }, 'The Command Inspector needs the OpenSees Studio desktop program (local OpenSees server). Use File › Export OpenSeesPy Script… in the browser version.'));
    D.open('OpenSees Command Inspector', h('div', { class: 'note' }, 'Listing the commands with the runner …'), null, '1100px');
    let R; try { R = await I.fetch(Mdl); } catch (e) { return D.open('OpenSees Command Inspector', h('pre', { class: 'note' }, 'Error: ' + e.message)); }
    const X = I.index(R.cmds), st = { scope: App.sel && App.sel.size ? 'sel' : 'all', lang: 'py', q: '', pick: null };
    const list = h('div', { class: 'mono', style: { height: '56vh', overflow: 'auto', border: '1px solid #ccd', padding: '4px', fontSize: '12px', whiteSpace: 'pre' } });
    const side = h('div', { style: { height: '56vh', overflow: 'auto', paddingLeft: '10px' } }, h('div', { class: 'small muted' }, 'Click a command to see what each argument means.'));
    const info = h('div', { class: 'small muted' });
    const idx = () => { let ii = R.cmds.map((c, i) => i);
      if (st.scope === 'sel') { const t = I.selectedTags(Mdl, R.a, App.sel || new Set()); ii = I.closure(R.cmds, X, t.ele, t.nodes); }
      if (st.q) { const q = st.q.toLowerCase(); ii = ii.filter(i => I.py(R.cmds[i]).toLowerCase().includes(q)); }
      return ii; };
    const draw = () => { const ii = idx(), max = 3000; list.innerHTML = '';
      ii.slice(0, max).forEach(i => { const c = R.cmds[i]; list.append(h('div', { style: { cursor: 'pointer', background: st.pick === i ? '#dbe8ff' : '' }, onclick: () => { st.pick = i; side.innerHTML = ''; side.append(I.explain(c)); draw(); } }, st.lang === 'py' ? I.py(c) : I.tcl(c))); });
      info.textContent = `${ii.length} of ${R.cmds.length} model-definition commands` + (ii.length > max ? ` (first ${max} shown — use the filter)` : '') + (st.scope === 'sel' ? ' · selected objects and what they depend on' : ''); };
    const name = (Mdl.name || 'model').replace(/[^\w\-]+/g, '_');
    const sel = (opts, v, fn) => h('select', { onchange: (e) => fn(e.target.value) }, ...opts.map(([k, t]) => h('option', { value: k, selected: k === v }, t)));
    const bar = h('div', { class: 'btns', style: { alignItems: 'center', gap: '8px', flexWrap: 'wrap' } },
      sel([['all', 'Whole model'], ['sel', 'Selected objects (with dependencies)']], st.scope, (v) => { st.scope = v; draw(); }),
      sel([['py', 'OpenSeesPy'], ['tcl', 'Tcl']], st.lang, (v) => { st.lang = v; draw(); }),
      h('input', { placeholder: 'Filter (e.g. element, Steel02, 101)', style: { width: '220px' }, oninput: (e) => { st.q = e.target.value; draw(); } }),
      h('button', { class: 'btn', onclick: () => App.download(name + '_model.py', R.py, 'text/x-python') }, 'Save model script .py'),
      h('button', { class: 'btn', onclick: () => App.download(name + '_model.tcl', R.tcl, 'text/plain') }, 'Save model script .tcl'),
      h('button', { class: 'btn', onclick: () => { const t = idx().map(i => (st.lang === 'py' ? I.py : I.tcl)(R.cmds[i])).join('\n'); navigator.clipboard && navigator.clipboard.writeText(t); App.toast && App.toast('Copied ' + idx().length + ' commands'); } }, 'Copy shown'));
    D.open('OpenSees Command Inspector', h('div', {}, bar, info,
      h('div', { style: { display: 'grid', gridTemplateColumns: '3fr 2fr', gap: '6px', marginTop: '6px' } }, list, side),
      h('div', { class: 'note' }, 'These are the commands the analysis runner gives OpenSees to define this model (nodes, restraints, materials, sections, elements, diaphragms, masses), in the same order. Units kN, m, s, t; compression negative; material stresses in kN/m² (models entered in MPa are wrapped in a Multiplier ×1000). Loads and the analysis commands of each load case are written when you run with “commands” (python model.py --commands=FILE), because they depend on the solver path (fallbacks, sub-steps).')),
      [h('button', { class: 'btn pri', onclick: () => D.close() }, 'Close')], '1100px');
    draw();
  };
})(window);
