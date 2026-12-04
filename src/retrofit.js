/* OpenSees Studio — D5: retrofit proposals put into the model (no before/after comparison, as requested by the user).
   Applied to the selected members; every change makes a new section (the original section stays for the other members) so it can be undone:
     · Concrete jacket (RC columns / beams): section b + 2t, h + 2t, new jacket concrete and new longitudinal bars and ties. The jacketed member is
       treated as monolithic with the bars of the jacket only (the old bars are left out: conservative, program simplification). Check the
       interface (dowels / roughening) separately; ACI 369.1 / ASCE 41-17 §10.3 and Eurocode 8-3 give monolithic factors that are not applied here.
     · FRP wrap (RC columns): the section gets the FRP jacket confinement (FRPConfinedConcrete02, fiber sections) with tj, Ej, εju.
     · Steel bracing: in the bay under each selected beam, braces between the bottom of one column and the top of the other (X, or one diagonal),
       with a chosen section (e.g. a Box with Behavior Fiber + buckling, or a BRB truss).
   Units: mm, MPa. */
(function (G) {
  const OS = G.OS; const RF = OS.Retrofit = {};
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const uniqueName = (m, base) => { let n = base, k = 2; while ((m.frameSections || []).some(s => s.name === n)) n = `${base}_${k++}`; return n; };
  // apply fn(section) → new section to the frames, one new section per original section; returns [{frames, from, to}]
  const remap = (m, frames, make) => {
    const made = {}, out = [];
    frames.forEach(f => { const s = m.frameSections.find(x => x.name === f.sec); if (!s) return;
      if (!(s.name in made)) { const n = make(s); made[s.name] = n ? n.name : null; if (n) { m.frameSections.push(n); out.push({ from: s.name, to: n.name, frames: [] }); } }
      if (made[s.name]) { f.sec = made[s.name]; out.find(o => o.to === made[s.name]).frames.push(f.id); } });
    return out;
  };
  RF.jacket = (m, ids, o = {}) => {
    const t = +o.t || 100, frames = m.frames.filter(f => ids.includes(f.id) && (f.kind === 'Column' || f.kind === 'Beam'));
    return remap(m, frames, s => { if (s.shape !== 'RectRC') return null; const n = clone(s);
      Object.assign(n, { name: uniqueName(m, `${s.name}-J${t}`), b: +s.b + 2 * t, h: +s.h + 2 * t, mat: o.mat || s.mat, rebarMat: o.rebarMat || s.rebarMat, nbB: +o.nb || s.nbB, nbH: +o.nb || s.nbH,
        dia: +o.dia || s.dia, cover: +o.cover || s.cover || 40, tie: +o.tie || s.tie, sTie: +o.sTie || s.sTie, retrofit: `concrete jacket ${t} mm on ${s.name}` });
      delete n.nbTop; delete n.nbBot; delete n.nbTop2; delete n.nbBot2;
      if (n.hingeType === 'Auto' || /^IMK_/.test(n.hingeMat || '')) { n.hingeType = 'Auto'; delete n.hingeMat; }   // automatic IMK regenerated for the new section
      return n; });
  };
  RF.frp = (m, ids, o = {}) => {
    const frames = m.frames.filter(f => ids.includes(f.id) && f.kind === 'Column');
    return remap(m, frames, s => { if (!['RectRC', 'CircRC'].includes(s.shape)) return null; const n = clone(s);
      Object.assign(n, { name: uniqueName(m, `${s.name}-FRP`), confModel: 'FRP jacket', frpT: +o.tj || 1.0, frpE: +o.Ej || 230000, frpEu: +o.eju || 0.015, retrofit: `FRP wrap on ${s.name}` });
      if (s.shape === 'CircRC') n.frpK = +o.k || 0.6;
      return n; });
  };
  // braces in the bays under the selected beams: X (two diagonals) or one diagonal
  RF.braces = (m, ids, o = {}) => {
    const nd = {}; m.nodes.forEach(n => { nd[n.id] = n; }); const out = [], sec = o.sec; if (!m.frameSections.some(s => s.name === sec)) return out;
    const colBelow = (id) => m.frames.find(f => f.kind === 'Column' && ((f.j === id && nd[f.i].z < nd[id].z) || (f.i === id && nd[f.j].z < nd[id].z)));
    m.frames.filter(f => ids.includes(f.id) && f.kind === 'Beam').forEach(b => {
      const ca = colBelow(b.i), cb = colBelow(b.j); if (!ca || !cb) return;
      const ba = nd[ca.i].z < nd[ca.j].z ? nd[ca.i] : nd[ca.j], bb = nd[cb.i].z < nd[cb.j].z ? nd[cb.i] : nd[cb.j], ta = nd[b.i], tb = nd[b.j];
      const pairs = o.pattern === 'diagonal' ? [[ba, tb]] : [[ba, tb], [bb, ta]];
      pairs.forEach(([p, q]) => { const f = OS.addFrame(m, p, q, sec, 'Brace'); if (f) { f.kind = 'Brace'; f.rel = { i: [1, 1, 0], j: [1, 1, 0] }; out.push(f.id); } });
    });
    return out;
  };
  RF.dialog = () => {
    const App = OS.App, m = App.M, h = OS.h, D = OS.Dlg, ids = [...(App.sel || [])], fr = m.frames.filter(f => ids.includes(f.id));
    if (!fr.length) return OS.say('Select the members to retrofit first (columns / beams for jackets and FRP, beams for the bays to brace).');
    const st = { kind: 'jacket', t: 100, mat: '', rebarMat: '', nb: 4, dia: 19, tie: 10, sTie: 100, tj: 1.0, Ej: 230000, eju: 0.015, sec: '', pattern: 'X' };
    const conc = m.materials.filter(x => x.type === 'Concrete').map(x => x.name), reb = m.materials.filter(x => x.type === 'Rebar').map(x => x.name), secs = m.frameSections.filter(s => ['Box', 'Pipe', 'ISteel'].includes(s.shape)).map(s => s.name);
    st.mat = conc[0] || ''; st.rebarMat = reb[0] || ''; st.sec = secs[0] || '';
    const body = h('div'), num = (k, lab, unit) => h('label', { style: { marginRight: '12px' } }, lab + ' ', h('input', { type: 'number', step: 'any', value: st[k], style: { width: '80px' }, onchange: e => { st[k] = +e.target.value; } }), unit ? ' ' + unit : '');
    const pick = (k, lab, list) => { const s = h('select', { onchange: e => { st[k] = e.target.value; } }, ...list.map(v => h('option', { value: v }, v))); s.value = st[k]; return h('label', { style: { marginRight: '12px' } }, lab + ' ', s); };
    const draw = () => { body.innerHTML = '';
      const kind = h('select', { onchange: e => { st.kind = e.target.value; draw(); } }, h('option', { value: 'jacket' }, 'Concrete jacket'), h('option', { value: 'frp' }, 'FRP wrap (columns)'), h('option', { value: 'braces' }, 'Steel bracing (bays under the selected beams)')); kind.value = st.kind;
      body.append(h('div', {}, 'Retrofit ', kind, ` — ${fr.length} selected member(s): ${fr.filter(f => f.kind === 'Column').length} columns, ${fr.filter(f => f.kind === 'Beam').length} beams`));
      const row = h('div', { style: { margin: '10px 0', lineHeight: '2.2' } }); body.append(row);
      if (st.kind === 'jacket') row.append(num('t', 'Jacket thickness', 'mm'), pick('mat', 'Jacket concrete', conc), pick('rebarMat', 'Bars', reb), num('nb', 'Bars per face'), num('dia', 'Bar Ø', 'mm'), num('tie', 'Tie Ø', 'mm'), num('sTie', 'Tie spacing', 'mm'),
        h('div', { class: 'note' }, 'New section b + 2t × h + 2t with the jacket bars only (old bars ignored, conservative). Design the interface (dowels, roughening) separately; monolithic factors of ACI 369.1 / Eurocode 8-3 are not applied.'));
      if (st.kind === 'frp') row.append(num('tj', 'FRP total thickness tj', 'mm'), num('Ej', 'Ej', 'MPa'), num('eju', 'Rupture strain εju'),
        h('div', { class: 'note' }, 'Confinement by the FRP jacket (FRPConfinedConcrete02) acts in fiber sections; set Behavior = Fiber for the retrofitted columns. Use the manufacturer’s design values.'));
      if (st.kind === 'braces') row.append(secs.length ? pick('sec', 'Brace section', secs) : h('b', {}, 'Define a steel brace section first (Box / Pipe / ISteel). '), pick('pattern', 'Pattern', ['X', 'diagonal']),
        h('div', { class: 'note' }, 'Braces from the bottom of one column to the top of the other in the bay under each selected beam, pinned for bending at both ends. Use a Fiber section with "Buckling brace" or a BRB (Truss) section.'));
    };
    draw();
    D.open('Retrofit Proposal (selected members)', body, [h('button', { class: 'btn pri', onclick: () => { App.snapshot && App.snapshot(); let msg = '';
      if (st.kind === 'jacket') { const r = RF.jacket(m, ids, st); msg = r.length ? r.map(q => `${q.from} → ${q.to} (${q.frames.length} members)`).join('\n') : 'No rectangular RC members selected.'; }
      if (st.kind === 'frp') { const r = RF.frp(m, ids, st); msg = r.length ? r.map(q => `${q.from} → ${q.to} (${q.frames.length} columns)`).join('\n') : 'No RC columns selected.'; }
      if (st.kind === 'braces') { const r = RF.braces(m, ids, st); msg = r.length ? `${r.length} braces added (${st.sec}).` : 'No bay found under the selected beams (needs columns below both beam ends).'; }
      App.refreshAll && App.refreshAll(); D.close(); OS.say(msg); } }, 'Apply to the model')], '760px');
  };
  if (OS.Tables && OS.Tables.add) OS.Tables.add('Model', 'Property Definitions', 'Retrofit sections', ({ m }) => {
    const rows = (m.frameSections || []).filter(s => s.retrofit).map(s => [s.name, s.retrofit, s.shape, s.b || s.D || '', s.h || '', s.mat, s.confModel === 'FRP jacket' ? `FRP tj ${s.frpT} mm, Ej ${s.frpE} MPa` : `${s.nbB}×${s.nbH} Ø${s.dia}`, (m.frames || []).filter(f => f.sec === s.name).length]);
    return { head: ['Section', 'Retrofit', 'Shape', 'b / D (mm)', 'h (mm)', 'Concrete', 'Bars / FRP', 'Members'], rows,
      note: 'Sections made by Design › Retrofit Proposal. Concrete jackets use the jacket bars only (old bars ignored) and no monolithic factors; FRP confinement acts in fiber sections. ' + (rows.length ? '' : 'None yet.') }; });
})(typeof window !== 'undefined' ? window : globalThis);
