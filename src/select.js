/* OpenSees Studio — selection tools: story scope (one / all / similar stories), Select menu, Select by Properties,
   select along a grid line, invert, previous selection. Selection = OS.App.sel (Set of object ids). */
(function (G) {
  const OS = G.OS, h = OS.h;
  const A = () => OS.App, M = () => OS.App.M;
  const btn = (t, fn, cls) => h('button', { class: 'btn ' + (cls || ''), onclick: fn }, t);
  const S = OS.Sel = { scope: 'one', prev: [] };
  const TOL = 1e-3, r3 = v => Math.round(v * 1000) / 1000;

  // ---------- story membership: an object belongs to the story at its TOP (a column to the floor it supports) ----------
  S.storyIndexAt = (z) => M().stories.findIndex(s => Math.abs(s.elev - z) < TOL);
  S.ptsOf = (o, t) => {
    const m = M(), N = id => OS.nodeById(m, id);
    if (t === 'node') return [[o.x, o.y, o.z]];
    if (t === 'frame' || t === 'link') { const a = N(o.i), b = N(o.j); return a && b ? [[a.x, a.y, a.z], [b.x, b.y, b.z]] : []; }
    if (t === 'area') return o.nodes.map(N).filter(Boolean).map(n => [n.x, n.y, n.z]);
    return [];
  };
  S.objects = () => { const m = M(); return [].concat(m.nodes.map(o => ({ o, t: 'node' })), m.frames.map(o => ({ o, t: 'frame' })), m.areas.map(o => ({ o, t: 'area' })), (m.linkEls || []).map(o => ({ o, t: 'link' }))); };
  S.kindOf = ({ o, t }) => t === 'node' ? 'Joint' : t === 'link' ? 'Link' : t === 'frame' ? (o.kind || 'Beam') : (o.kind || 'Slab');
  S.storyOf = (x) => { const P = S.ptsOf(x.o, x.t); if (!P.length) return -1; return S.storyIndexAt(Math.max(...P.map(p => p[2]))); };

  // ---------- story scope ----------
  S.similarOf = (k) => { const st = M().stories, key = s => s.similarTo || s.name, kk = key(st[k] || {}); return st.map((s, i) => i).filter(i => i > 0 && key(st[i]) === kk); };
  S.targetStories = (k) => {
    const n = M().stories.length;
    if (S.scope === 'all') return Array.from({ length: n - 1 }, (_, i) => i + 1);
    if (S.scope === 'similar') { const t = S.similarOf(k); return t.length ? t : [k]; }
    return [k];
  };
  // the same object (same plan position, same type, same vertical extent) on the other stories of the scope
  S.expand = (ids) => {
    if (S.scope === 'one') return ids;
    const all = S.objects(), st = M().stories, sig = (x) => {
      const P = S.ptsOf(x.o, x.t); if (!P.length) return null;
      const zt = Math.max(...P.map(p => p[2])), k = S.storyIndexAt(zt); if (k < 0) return null;
      const span = P.map(p => { const kb = S.storyIndexAt(p[2]); return kb < 0 ? 'x' + r3(zt - p[2]) : k - kb; });
      return { k, key: x.t + '|' + S.kindOf(x) + '|' + P.map((p, i) => r3(p[0]) + ',' + r3(p[1]) + ',' + span[i]).sort().join(';') };
    };
    const idx = new Map(); all.forEach(x => { const s = sig(x); if (s) idx.set(s.key + '@' + s.k, x.o.id); });
    const byId = new Map(all.map(x => [x.o.id, x])), out = new Set(ids);
    ids.forEach(id => { const x = byId.get(id); if (!x) return; const s = sig(x); if (!s) return; S.targetStories(s.k).forEach(kk => { const o = idx.get(s.key + '@' + kk); if (o) out.add(o); }); });
    void st; return [...out];
  };
  S.setScope = (v) => { S.scope = v; const e = document.getElementById('tbScope'); if (e) e.value = v; A().allStories = v !== 'one'; A().toast({ one: 'Story scope: one story', all: 'Story scope: all stories — drawing and plan selection act on every story', similar: 'Story scope: similar stories (Define › Stories & Grids › Similar to)' }[v]); };

  // ---------- apply a set of ids: add / remove / replace ----------
  S.remember = () => { S.prev = [...A().sel]; };
  S.apply = (ids, op = 'add') => {
    const sel = A().sel; S.remember();
    if (op === 'replace') sel.clear();
    ids.forEach(id => op === 'remove' ? sel.delete(id) : sel.add(id));
    A().refreshSel(); A().toast(`${op === 'remove' ? 'Deselected' : 'Selected'} ${ids.length} objects · ${sel.size} in the selection`);
  };
  S.byKind = (kinds, op) => S.apply(S.objects().filter(x => kinds.includes(S.kindOf(x))).map(x => x.o.id), op);
  S.supports = (op) => S.apply(M().nodes.filter(n => (n.restraint || []).some(v => v) || n.spring).map(n => n.id), op);
  S.invert = () => { const sel = A().sel, ids = S.objects().map(x => x.o.id).filter(id => !sel.has(id)); S.remember(); sel.clear(); ids.forEach(i => sel.add(i)); A().refreshSel(); A().toast(sel.size + ' objects selected'); };
  S.previous = () => { const p = S.prev.slice(); S.remember(); const sel = A().sel; sel.clear(); p.forEach(i => sel.add(i)); A().refreshSel(); A().toast('Previous selection: ' + sel.size + ' objects'); };
  S.clear = () => { S.remember(); A().sel.clear(); A().refreshSel(); };

  // ---------- Select by Properties (every criterion that has a tick must match; untouched groups = no filter) ----------
  S.dialog = (preset = {}) => {
    const m = M(), D = OS.Dlg;
    const groups = [
      ['types', 'Object type', ['Joint', 'Column', 'Beam', 'Brace', 'Slab', 'Wall', 'Link']],
      ['stories', 'Story (objects whose top is on the story; columns and walls belong to the floor they support)', m.stories.map(s => s.name)],
      ['fsec', 'Frame section', m.frameSections.map(s => s.name)],
      ['ssec', 'Shell section (slab / wall)', m.shellSections.map(s => s.name)],
      ['mat', 'Material (of the section)', m.materials.filter(x => x.type !== 'Uniaxial').map(x => x.name)],
      ['gx', 'On grid line X (all points on the line)', (m.grids.x || []).map(g => g.id + ' (x = ' + g.c + ')')],
      ['gy', 'On grid line Y (all points on the line)', (m.grids.y || []).map(g => g.id + ' (y = ' + g.c + ')')],
      ['group', 'Group', (m.groups || []).map(g => g.name)], ['pier', 'Pier / spandrel label', (m.piers || []).map(g => g.name).concat((m.spandrels || []).map(g => g.name))],
      ['load', 'Loaded in pattern', m.patterns.map(p => p.name)],
      ['misc', 'Joints', ['Supports (restrained / spring)', 'Free joints']],
    ];
    const pick = {}; groups.forEach(([k]) => { pick[k] = new Set(preset[k] || []); });
    const o = { op: preset.op || 'add' };
    const cnt = h('b');
    const match = () => {
      const sec = n => m.frameSections.find(s => s.name === n) || m.shellSections.find(s => s.name === n) || {};
      const gx = [...pick.gx].map(t => +t.match(/x = ([-\d.e]+)/)[1]), gy = [...pick.gy].map(t => +t.match(/y = ([-\d.e]+)/)[1]);
      const loaded = new Set(); if (pick.load.size) { m.loads.frame.filter(l => pick.load.has(l.pat)).forEach(l => loaded.add(l.frame)); m.loads.area.filter(l => pick.load.has(l.pat)).forEach(l => loaded.add(l.area)); m.loads.nodal.filter(l => pick.load.has(l.pat)).forEach(l => loaded.add(l.node)); }
      return S.objects().filter(x => {
        const kd = S.kindOf(x), P = S.ptsOf(x.o, x.t);
        if (pick.types.size && !pick.types.has(kd)) return false;
        if (pick.stories.size) { const k = S.storyOf(x); if (k < 0 || !pick.stories.has(m.stories[k].name)) return false; }
        if (pick.fsec.size && !(x.t === 'frame' && pick.fsec.has(x.o.sec))) return false;
        if (pick.ssec.size && !(x.t === 'area' && pick.ssec.has(x.o.sec))) return false;
        if (pick.mat.size) { if (!(x.t === 'frame' || x.t === 'area')) return false; const s = sec(x.o.sec); if (!pick.mat.has(s.mat) && !pick.mat.has(s.rebarMat)) return false; }
        if (gx.length && !gx.some(c => P.length && P.every(p => Math.abs(p[0] - c) < TOL))) return false;
        if (gy.length && !gy.some(c => P.length && P.every(p => Math.abs(p[1] - c) < TOL))) return false;
        if (pick.load.size && !loaded.has(x.o.id)) return false;
        if (pick.group.size && !(x.o.groups || []).some(g => pick.group.has(g))) return false;
        if (pick.pier.size && !(pick.pier.has(x.o.pier) || pick.pier.has(x.o.spandrel))) return false;
        if (pick.misc.size) { if (x.t !== 'node') return false; const sup = (x.o.restraint || []).some(v => v) || !!x.o.spring; if (!(pick.misc.has('Supports (restrained / spring)') && sup) && !(pick.misc.has('Free joints') && !sup)) return false; }
        return true;
      }).map(x => x.o.id);
    };
    const upd = () => { cnt.textContent = match().length + ' objects match'; };
    const box = h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(230px,1fr))', gap: '8px', maxHeight: '58vh', overflow: 'auto' } });
    groups.forEach(([k, lab, items]) => {
      if (!items.length) return;
      const list = h('div', { style: { maxHeight: '150px', overflow: 'auto' } });
      const draw = () => { list.innerHTML = ''; items.forEach(it => list.append(h('label', { class: 'ck', style: { display: 'block' } }, h('input', { type: 'checkbox', checked: pick[k].has(it), onchange: e => { e.target.checked ? pick[k].add(it) : pick[k].delete(it); upd(); } }), ' ' + it))); };
      draw();
      box.append(h('div', { style: { border: '1px solid #d6dce5', borderRadius: '6px', padding: '4px 8px' } }, h('div', { class: 'small' }, h('b', {}, lab)), list,
        h('div', { class: 'small' }, h('a', { href: '#', onclick: e => { e.preventDefault(); items.forEach(i => pick[k].add(i)); draw(); upd(); } }, 'all'), ' · ', h('a', { href: '#', onclick: e => { e.preventDefault(); pick[k].clear(); draw(); upd(); } }, 'none'))));
    });
    D._commitOnX = true;
    D.open('Select by Properties', h('div', {},
      h('div', { class: 'small muted' }, 'Tick the values to filter by. Inside a group any ticked value matches; between groups all must match (e.g. Column + Story5 + K700 = the K700 columns of Story5). Groups without ticks are not used.'),
      D.form(o, [['op', 'Operation', 'select', ['add', 'remove', 'replace']]]), box, h('div', { style: { marginTop: '6px' } }, cnt)),
      [btn('Close', () => D.close()), btn('Apply', () => { S.apply(match(), o.op); upd(); }), btn('Apply & Close', () => { S.apply(match(), o.op); D.close(); }, 'pri')], 'min(1000px,96vw)');
    upd();
  };

  // ---------- visibility (View menu) ----------
  const VIS = () => { const a = A(); a.hidden = a.hidden || new Set(); return a.hidden; };
  const setHidden = (ids) => { S.prevHidden = [...VIS()]; const hs = VIS(); hs.clear(); ids.forEach(i => hs.add(i)); A().viewer.dirty = true; A().toast(hs.size ? `${hs.size} objects hidden — View › Show All Objects (Shift+Ctrl+A) shows them again` : 'All objects shown', 2200); };
  S.showSelectedOnly = () => { const sel = A().sel; if (!sel.size) return OS.say('Select the objects to keep visible first.'); const keep = new Set(sel);
    // keep the joints of the kept frames / shells / links visible too
    S.objects().forEach(x => { if (keep.has(x.o.id) && x.t !== 'node') (x.t === 'area' ? x.o.nodes : [x.o.i, x.o.j]).forEach(n => keep.add(n)); });
    setHidden(S.objects().map(x => x.o.id).filter(id => !keep.has(id))); };
  S.hideSelected = () => { const sel = A().sel; if (!sel.size) return OS.say('Select the objects to hide first.'); setHidden([...VIS(), ...sel]); S.clear(); };
  S.invertVisibility = () => { const hs = VIS(); setHidden(S.objects().map(x => x.o.id).filter(id => !hs.has(id))); };
  S.prevVisibility = () => setHidden(S.prevHidden || []);
  S.showAll = () => setHidden([]);

  // ---------- menu (inserted by ui.js) ----------
  const items = (op) => [
    ...(op === 'add' ? [['All', () => { S.remember(); A().selectAll(); }, 'Ctrl+A']] : []),
    ['Joints', () => S.byKind(['Joint'], op)], ['Supports', () => S.supports(op)], ['Columns', () => S.byKind(['Column'], op)], ['Beams', () => S.byKind(['Beam'], op)], ['Braces', () => S.byKind(['Brace'], op)],
    ['Floors (slabs)', () => S.byKind(['Slab'], op)], ['Walls', () => S.byKind(['Wall'], op)], ['Links', () => S.byKind(['Link'], op)], '-',
    ['By Properties (type × story × section × material × grid × group × label × load)…', () => S.dialog({ op })], ['Groups…', () => S.dialog({ op })], ['Objects on Story…', () => S.dialog({ op })], ['Objects along Grid Line…', () => S.dialog({ op })]];
  S.menu = () => [
    ['Select', items('add')], ['Deselect', items('remove')], '-',
    ['Invert Selection', () => S.invert(), 'Ctrl+K'], ['Get Previous Selection', () => S.previous(), 'Ctrl+J'], ['Clear Selection', () => S.clear(), 'Ctrl+Q'], '-',
    ['Story Scope (plan view)', [['One story', () => S.setScope('one')], ['All stories', () => S.setScope('all')], ['Similar stories', () => S.setScope('similar')]]],
  ];
})(window);
