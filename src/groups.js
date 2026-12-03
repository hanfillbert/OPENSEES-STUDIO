/* OpenSees Studio — Groups, Pier / Spandrel labels and Section Cuts (definitions and assignments).
   Groups: M.groups [{name}], object.groups [names].  Piers: M.piers [{name}], frame/area.pier.  Spandrels: M.spandrels, frame/area.spandrel.
   Section cuts: M.sectionCuts [{name, group, plane: 'Z'|'X'|'Y', c (m), side: '+'|'-'}] — the resultant of the forces in the
   elements of the group that touch the plane, on the chosen side (computed by the runner from ops.eleForce). */
(function (G) {
  const OS = G.OS, h = OS.h;
  const A = () => OS.App, M = () => OS.App.M;
  const btn = (t, fn, cls) => h('button', { class: 'btn ' + (cls || ''), onclick: fn }, t);
  const GR = OS.Groups = {};
  const ensure = () => { const m = M(); m.groups = m.groups || []; m.piers = m.piers || []; m.spandrels = m.spandrels || []; m.sectionCuts = m.sectionCuts || []; return m; };
  const objs = () => { const m = M(); return [].concat(m.nodes, m.frames, m.areas, m.linkEls || []); };
  GR.members = (g) => objs().filter(o => (o.groups || []).includes(g));
  const count = (list, key, v) => list.filter(o => (key === 'groups' ? (o.groups || []).includes(v) : o[key] === v)).length;

  // ---------- generic name list (groups / piers / spandrels) ----------
  const nameList = (title, listKey, objKey, note) => {
    const m = ensure(), D = OS.Dlg;
    D.listEditor({ title, list: m[listKey], kind: listKey, sub: o => { const m_ = M(); const n = objKey === 'groups' ? GR.members(o.name).length : count(m_.frames, objKey, o.name) + count(m_.areas, objKey, o.name); return n + ' objects'; },
      make: () => ({ name: listKey === 'groups' ? 'Group1' : listKey === 'piers' ? 'P1' : 'S1' }),
      fields: [['name', 'Name', 'text']],
      extra: (o) => h('div', { class: 'small muted' }, note, h('div', { style: { marginTop: '6px' } }, btn('Select its objects', () => { const sel = A().sel; sel.clear(); objs().forEach(x => { if (objKey === 'groups' ? (x.groups || []).includes(o.name) : x[objKey] === o.name) sel.add(x.id); }); A().refreshSel(); }))) });
  };
  GR.defineGroups = () => nameList('Define Groups', 'groups', 'groups', 'A group is a named set of joints, frames, shells and links. Use it to select (Select › By Properties), to define section cuts, or to filter tables. Assign › Assign Objects to Group adds the selected objects.');
  GR.definePiers = () => nameList('Define Pier Labels', 'piers', 'pier', 'A pier is a vertical wall (shells / MVLEM walls) and/or columns that act together. Assign › Shell / Frame › Pier Label. Pier forces (P, V2, V3, T, M2, M3) are reported at the top and bottom of every story.');
  GR.defineSpandrels = () => nameList('Define Spandrel Labels', 'spandrels', 'spandrel', 'A spandrel is a horizontal coupling element (beam or wall strip between openings). Assign › Frame / Shell › Spandrel Label. Spandrel forces are reported at its left and right ends.');

  // ---------- assignments ----------
  const pickSel = (types) => { const sel = A().sel, m = M(); const all = [].concat(types.includes('node') ? m.nodes : [], types.includes('frame') ? m.frames : [], types.includes('area') ? m.areas : [], types.includes('link') ? (m.linkEls || []) : []); return all.filter(o => sel.has(o.id)); };
  GR.assignGroup = () => {
    const m = ensure(), D = OS.Dlg, so = pickSel(['node', 'frame', 'area', 'link']);
    if (!so.length) return OS.say('Select the objects first.');
    const o = { group: (m.groups[0] || {}).name || '', op: 'add', newName: m.groups.length ? '' : 'Group1' };
    D.open('Assign Objects to Group', h('div', {}, h('div', { class: 'small' }, so.length + ' selected objects'), D.form(o, [['group', 'Group', 'select', () => M().groups.map(g => g.name)], ['newName', 'or a new group named', 'text'], ['op', 'Operation', 'select', ['add', 'remove', 'replace (group = selection)']]])),
      [btn('Cancel', () => D.cancel()), btn('OK', () => {
        A().snapshot(); let g = o.group; if (!g && !(o.newName || '').trim()) return OS.say('Choose a group or type a new name.'); if (o.newName && o.newName.trim()) { g = o.newName.trim(); if (!m.groups.some(x => x.name === g)) m.groups.push({ name: g }); }
        if (o.op.startsWith('replace')) objs().forEach(x => { if (x.groups) x.groups = x.groups.filter(n => n !== g); });
        so.forEach(x => { x.groups = (x.groups || []).filter(n => n !== g); if (o.op !== 'remove') x.groups.push(g); if (!x.groups.length) delete x.groups; });
        D.close(); A().refreshAll && A().refreshAll(); A().toast(`${so.length} objects ${o.op === 'remove' ? 'removed from' : 'in'} group ${g}`);
      }, 'pri')]);
  };
  const assignLabel = (listKey, objKey, title) => {
    const m = ensure(), D = OS.Dlg, so = pickSel(['frame', 'area']);
    if (!so.length) return OS.say('Select the walls / columns / beams first.');
    const o = { label: (m[listKey][0] || {}).name || '', newName: '' };
    D.open(title, h('div', {}, h('div', { class: 'small' }, so.length + ' selected frames / shells'), D.form(o, [['label', 'Label', 'select', () => ['(none)'].concat(M()[listKey].map(g => g.name))], ['newName', 'or a new label', 'text']])),
      [btn('Cancel', () => D.cancel()), btn('OK', () => {
        A().snapshot(); let v = o.newName && o.newName.trim() ? o.newName.trim() : o.label; if (v && v !== '(none)' && !m[listKey].some(x => x.name === v)) m[listKey].push({ name: v });
        so.forEach(x => { if (!v || v === '(none)') delete x[objKey]; else x[objKey] = v; });
        D.close(); A().refreshAll && A().refreshAll(); A().toast(`${objKey} ${v} → ${so.length} objects`);
      }, 'pri')]);
  };
  GR.assignPier = () => assignLabel('piers', 'pier', 'Assign Pier Label');
  GR.assignSpandrel = () => assignLabel('spandrels', 'spandrel', 'Assign Spandrel Label');
  // quick piers: every wall stack in plan (walls on the same plan line) gets its own label P1, P2, …
  GR.autoPiers = () => {
    const m = ensure(); A().snapshot(); const key = a => { const P = a.nodes.map(id => OS.nodeById(m, id)); const xs = P.map(p => p.x), ys = P.map(p => p.y); return [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)].map(v => v.toFixed(2)).join(','); };
    const map = new Map(); let k = m.piers.length; m.areas.filter(a => a.kind === 'Wall').forEach(a => { const kk = key(a); if (!map.has(kk)) { map.set(kk, 'P' + (++k)); m.piers.push({ name: 'P' + k }); } a.pier = map.get(kk); });
    A().refreshAll && A().refreshAll(); A().toast(map.size + ' pier labels created (one per wall in plan)');
  };

  // ---------- section cuts ----------
  GR.defineCuts = () => {
    const m = ensure(), D = OS.Dlg;
    if (!m.groups.length) m.groups.push({ name: 'ALL' });
    D.listEditor({ title: 'Define Section Cuts', list: m.sectionCuts, kind: 'cut', sub: o => `${o.group} · ${o.plane} = ${o.c}`,
      make: () => ({ name: 'SCut1', group: (M().groups[0] || {}).name || 'ALL', plane: 'Z', c: M().stories[0].elev, side: '+' }),
      fields: [['name', 'Name', 'text'], ['group', 'Group (objects cut)', 'select', () => ['ALL (all objects)'].concat(M().groups.map(g => g.name))],
        ['plane', 'Cutting plane', 'select', ['Z', 'X', 'Y']], ['c', 'Plane position (Z = elevation, X / Y = coordinate)', 'num', 'm'],
        ['side', 'Forces on the part', 'select', ['+', '-']]],
      extra: (o) => h('div', { class: 'small muted' }, 'The cut sums the forces of the elements of the group that touch the plane and lie on the chosen side (+ = above / towards +X / +Y). ' +
        'Reported: P (normal force, + tension), V2, V3 (shear), T, M2, M3 about the centroid of the cut joints, plus FX FY FZ MX MY MZ in global axes. Units kN, kNm. ' +
        'Example: group of the core walls, plane Z = 0, side + → base forces of the core. Elevations: ' + M().stories.map(s => `${s.name} ${s.elev}`).join(', ')) });
  };

  // ---------- analysis definition: A.cuts (called from OS.buildAnalysis) ----------
  // each cut: { name, kind, story, loc, n:[3] plane normal (positive side), p:[3] point, e2, e3 (local axes), c:[3] centre, eles:[tags] }
  GR.buildCuts = (m, A_) => {
    const cuts = [], tol = 1e-3, xyz = {}; A_.nodes.forEach(n => { xyz[n[0]] = [n[1], n[2], n[3]]; });
    const eleList = []; // {tag, obj, nodes:[tags]}
    const byObj = new Map(); const addE = (obj, tag, nodes) => { if (tag == null) return; const e = { tag, obj, nodes }; eleList.push(e); if (!byObj.has(obj)) byObj.set(obj, []); byObj.get(obj).push(e); };
    (A_.frames || []).forEach(f => addE(f.fid, f.tag, [f.i, f.j]));
    (A_.shells || []).forEach(s => addE(s.aid, s.tag, s.nodes));
    (A_.mvlem || []).forEach(s => addE(s.aid, s.tag, s.nodes));
    (A_.links || []).forEach(l => addE(l.lid, l.tag, l.nodes));
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const make = (name, kind, extra, elems, n, p, e2) => {
      const sel = elems.filter(e => { const d = e.nodes.map(t => xyz[t] ? dot(sub(xyz[t], p), n) : NaN); return d.every(v => v > -tol) && d.some(v => Math.abs(v) < tol); });
      if (!sel.length) return;
      const on = new Set(); sel.forEach(e => e.nodes.forEach(t => { if (xyz[t] && Math.abs(dot(sub(xyz[t], p), n)) < tol) on.add(t); }));
      const c = [0, 1, 2].map(k => [...on].reduce((s, t) => s + xyz[t][k], 0) / on.size);
      const e3 = extra.e3 || cross(n, e2); delete extra.e3;
      cuts.push(Object.assign({ name, kind, n, p, c, e2, e3, eles: sel.map(e => e.tag) }, extra));
    };
    const all = eleList, inObjs = (ids) => all.filter(e => ids.has(e.obj));
    // user section cuts
    (m.sectionCuts || []).forEach(sc => {
      const ids = /^ALL/.test(sc.group || '') ? null : new Set(GR.members(sc.group).map(o => o.id));
      const elems = ids ? inObjs(ids) : all, sg = sc.side === '-' ? -1 : 1;
      const n = sc.plane === 'X' ? [sg, 0, 0] : sc.plane === 'Y' ? [0, sg, 0] : [0, 0, sg], p = sc.plane === 'X' ? [+sc.c, 0, 0] : sc.plane === 'Y' ? [0, +sc.c, 0] : [0, 0, +sc.c];
      const e2 = sc.plane === 'Z' ? [1, 0, 0] : [0, 0, 1];
      make(sc.name, 'cut', {}, elems, n, p, e2);
    });
    // piers: top and bottom of every story
    const st = m.stories;
    const planAxis = (objsIds) => { // direction along the wall length from the plan extent of the pier's joints
      const pts = []; all.filter(e => objsIds.has(e.obj)).forEach(e => e.nodes.forEach(t => xyz[t] && pts.push(xyz[t])));
      if (!pts.length) return [1, 0, 0];
      const mx = pts.reduce((s, q) => s + q[0], 0) / pts.length, my = pts.reduce((s, q) => s + q[1], 0) / pts.length; let sxx = 0, syy = 0, sxy = 0;
      pts.forEach(q => { sxx += (q[0] - mx) ** 2; syy += (q[1] - my) ** 2; sxy += (q[0] - mx) * (q[1] - my); });
      if (sxx + syy < 1e-9) return [1, 0, 0];
      const th = 0.5 * Math.atan2(2 * sxy, sxx - syy); return [Math.cos(th), Math.sin(th), 0];
    };
    (m.piers || []).forEach(pr => {
      const ids = new Set(m.frames.filter(f => f.pier === pr.name).map(f => f.id).concat(m.areas.filter(a => a.pier === pr.name).map(a => a.id)));
      if (!ids.size) return; const e2 = planAxis(ids);
      for (let k = 1; k < st.length; k++) {
        const z0 = st[k - 1].elev, z1 = st[k].elev, inStory = inObjs(ids).filter(e => { const zs = e.nodes.map(t => (xyz[t] || [0, 0, NaN])[2]); const zc = zs.reduce((a, b) => a + b, 0) / zs.length; return zc > z0 + tol && zc < z1 - tol; });
        const e3 = cross([0, 0, 1], e2);
        make(`${pr.name}`, 'pier', { story: st[k].name, loc: 'Bottom', e3 }, inStory, [0, 0, 1], [0, 0, z0], e2);
        make(`${pr.name}`, 'pier', { story: st[k].name, loc: 'Top', e3 }, inStory, [0, 0, -1], [0, 0, z1], e2);
      }
    });
    // spandrels: left and right end (along the spandrel axis), per story level
    (m.spandrels || []).forEach(sp => {
      const objsS = m.frames.filter(f => f.spandrel === sp.name).map(f => f.id).concat(m.areas.filter(a => a.spandrel === sp.name).map(a => a.id));
      if (!objsS.length) return; const ids = new Set(objsS), elems = inObjs(ids), ax = planAxis(ids);
      const byStory = new Map(); elems.forEach(e => { const zt = Math.max(...e.nodes.map(t => (xyz[t] || [0, 0, -1e9])[2])); const s = st.reduce((b, s_) => (Math.abs(s_.elev - zt) < Math.abs(b.elev - zt) ? s_ : b), st[0]); if (!byStory.has(s.name)) byStory.set(s.name, []); byStory.get(s.name).push(e); });
      byStory.forEach((es, sname) => {
        const sv = es.flatMap(e => e.nodes.map(t => xyz[t] ? dot(xyz[t], ax) : NaN)).filter(isFinite); const s0 = Math.min(...sv), s1 = Math.max(...sv);
const e3 = cross(ax, [0, 0, 1]);
        make(sp.name, 'spandrel', { story: sname, loc: 'Left', e3 }, es, ax, ax.map(v => v * s0), [0, 0, 1]);
        make(sp.name, 'spandrel', { story: sname, loc: 'Right', e3 }, es, ax.map(v => -v), ax.map(v => v * s1), [0, 0, 1]);
      });
    });
    return cuts;
  };
})(window);
