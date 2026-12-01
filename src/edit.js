/* OpenSees Studio — modelling productivity: copy / paste, move, replicate (linear), quick assign, snap & view controls */
(function (G) {
  const OS = G.OS, h = OS.h, $ = OS.$;
  const A = () => OS.App, M = () => OS.App.M;
  const btn = (t, fn, cls, title) => h('button', { class: 'btn ' + (cls || ''), onclick: fn, title: title || '' }, t);
  const E = OS.Edit = { clip: null };

  // objects of the selection, with their geometry in coordinates (so they can be pasted anywhere)
  E.collect = () => {
    const m = M(), s = A().sel, P = id => { const n = OS.nodeById(m, id); return [n.x, n.y, n.z]; };
    const frames = m.frames.filter(f => s.has(f.id)).map(f => ({ a: P(f.i), b: P(f.j), sec: f.sec, kind: f.kind, angle: f.angle, rel: OS.clone(f.rel), loads: m.loads.frame.filter(l => l.frame === f.id).map(OS.clone) }));
    const areas = m.areas.filter(a => s.has(a.id)).map(a => ({ pts: a.nodes.map(P), sec: a.sec, kind: a.kind, loads: m.loads.area.filter(l => l.area === a.id).map(OS.clone) }));
    const links = m.linkEls.filter(l => s.has(l.id)).map(l => ({ a: P(l.i), b: P(l.j), prop: l.prop }));
    const nodes = m.nodes.filter(n => s.has(n.id)).map(n => ({ p: [n.x, n.y, n.z], restraint: n.restraint.slice(), spring: n.spring, loads: m.loads.nodal.filter(l => l.node === n.id).map(OS.clone) }));
    return { frames, areas, links, nodes };
  };
  E.count = (c) => c ? c.frames.length + c.areas.length + c.links.length + c.nodes.length : 0;
  E.copy = () => { const c = E.collect(); if (!E.count(c)) return OS.say('Select objects first'); E.clip = c; A().toast(`Copied: ${c.frames.length} frames, ${c.areas.length} areas, ${c.links.length} links, ${c.nodes.length} joints`); };
  // place a collection with offset d (m); returns ids of the new objects
  E.place = (c, d) => {
    const m = M(), N = p => OS.getNode(m, +(p[0] + d[0]).toFixed(6), +(p[1] + d[1]).toFixed(6), +(p[2] + d[2]).toFixed(6)), ids = [];
    c.nodes.forEach(o => { const n = N(o.p); if (o.restraint.some(v => v)) n.restraint = o.restraint.slice(); if (o.spring) n.spring = o.spring; o.loads.forEach(l => m.loads.nodal.push(Object.assign(OS.clone(l), { node: n.id }))); ids.push(n.id); });
    c.frames.forEach(o => { const f = OS.addFrame(m, N(o.a), N(o.b), o.sec, o.kind); if (!f) return; f.angle = o.angle; f.rel = OS.clone(o.rel); o.loads.forEach(l => m.loads.frame.push(Object.assign(OS.clone(l), { frame: f.id }))); ids.push(f.id); });
    c.areas.forEach(o => { const a = OS.addArea(m, o.pts.map(N), o.sec, o.kind); o.loads.forEach(l => m.loads.area.push(Object.assign(OS.clone(l), { area: a.id }))); ids.push(a.id); });
    c.links.forEach(o => { const l = { id: OS.uid('l'), i: N(o.a).id, j: N(o.b).id, prop: o.prop }; m.linkEls.push(l); ids.push(l.id); });
    // keep the story list consistent when pasting above the top story
    const zs = new Set(m.stories.map(s => +s.elev.toFixed(4))); m.nodes.forEach(n => { const z = +n.z.toFixed(4); if (!zs.has(z) && (c.frames.length || c.areas.length)) { zs.add(z); m.stories.push({ name: 'Story' + m.stories.length, elev: z }); } }); m.stories.sort((a, b) => a.elev - b.elev);
    return ids;
  };
  // offset/copies dialog shared by Paste, Replicate and Move
  E.offsetDialog = (title, withCopies, onOk) => {
    const st = E._last = E._last || { dx: 0, dy: 0, dz: 0, n: 1, story: '' };
    const stories = ['', ...M().stories.map(s => s.name)];
    const frm = OS.Dlg.form(st, [['dx', 'dX', 'num', 'm'], ['dy', 'dY', 'num', 'm'], ['dz', 'dZ', 'num', 'm'], ...(withCopies ? [['n', 'Number of copies', 'num']] : []), ['story', 'Or: to story (dZ from the lowest selected level)', 'select', stories]]);
    OS.Dlg.open(title, h('div', {}, frm, h('div', { class: 'small muted' }, 'Offsets are in meters. Copies are placed at 1×, 2×, … the offset. Joints that land on existing joints are merged.')), [btn('Cancel', () => OS.Dlg.close()), btn('OK', () => { onOk(st); OS.Dlg.close(); }, 'pri')], '520px');
  };
  const dzToStory = (c, st) => { if (!st.story) return +st.dz || 0; const s = M().stories.find(x => x.name === st.story); const zs = [...c.frames.flatMap(f => [f.a[2], f.b[2]]), ...c.areas.flatMap(a => a.pts.map(p => p[2])), ...c.nodes.map(n => n.p[2]), ...c.links.flatMap(l => [l.a[2], l.b[2]])]; const top = c.frames.length || c.areas.length ? Math.max(...zs) : Math.min(...zs); return s ? s.elev - top : 0; };
  E.paste = () => {
    if (!E.clip) return OS.say('Nothing copied yet (Ctrl+C)');
    E.offsetDialog('Paste — offset', true, st => { A().snapshot(); const d0 = [+st.dx || 0, +st.dy || 0, dzToStory(E.clip, st)], ids = []; for (let k = 1; k <= Math.max(1, +st.n || 1); k++) ids.push(...E.place(E.clip, d0.map(v => v * k))); A().sel = new Set(ids); A().changed(); A().toast(`${ids.length} objects pasted`); });
  };
  E.replicate = () => { const c = E.collect(); if (!E.count(c)) return OS.say('Select objects first'); E.clip = c; E.offsetDialog('Replicate (linear)', true, st => { A().snapshot(); const d0 = [+st.dx || 0, +st.dy || 0, dzToStory(c, st)]; let n = 0; for (let k = 1; k <= Math.max(1, +st.n || 1); k++) n += E.place(c, d0.map(v => v * k)).length; A().changed(); A().toast(`${n} objects created`); }); };
  E.move = () => {
    const so = A().selObjs(); const ids = new Set(so.nodes.map(n => n.id)); so.frames.forEach(f => { ids.add(f.i); ids.add(f.j); }); so.areas.forEach(a => a.nodes.forEach(n => ids.add(n))); so.links.forEach(l => { ids.add(l.i); ids.add(l.j); });
    if (!ids.size) return OS.say('Select objects first');
    E.offsetDialog('Move — offset', false, st => { A().snapshot(); const c = E.collect(); const d = [+st.dx || 0, +st.dy || 0, dzToStory(c, st)]; M().nodes.forEach(n => { if (ids.has(n.id)) { n.x = +(n.x + d[0]).toFixed(6); n.y = +(n.y + d[1]).toFixed(6); n.z = +(n.z + d[2]).toFixed(6); } }); A().changed(); A().toast(`${ids.size} joints moved (shared joints move too)`); });
  };

  // ---------- quick assign panel (shown in Properties for any multi-selection) ----------
  E.quickAssign = () => {
    const so = A().selObjs(), m = M(), box = h('div'); const D = OS.Dlg;
    box.append(h('h4', {}, 'Quick assign'));
    const row = (lab, ...els) => box.append(h('div', { style: { display: 'flex', gap: '6px', alignItems: 'center', margin: '4px 0', flexWrap: 'wrap' } }, h('span', { class: 'small', style: { minWidth: '72px' } }, lab), ...els));
    const apply = (fn, msg) => { A().snapshot(); fn(); A().changed(); A().toast(msg); };
    if (so.frames.length) {
      const sel = h('select'); m.frameSections.forEach(s => sel.append(h('option', { value: s.name }, s.name)));
      row('Section', sel, btn('Apply', () => apply(() => so.frames.forEach(f => { f.sec = sel.value; }), `Section ${sel.value} → ${so.frames.length} frames`)));
      row('Releases', btn('Fixed', () => apply(() => so.frames.forEach(f => { f.rel = { i: [0, 0, 0], j: [0, 0, 0] }; }), 'Ends fixed')), btn('Pinned', () => apply(() => so.frames.forEach(f => { f.rel = { i: [1, 1, 0], j: [1, 1, 0] }; }), 'M2/M3 released at both ends')));
      const pat = h('select'); m.patterns.forEach(p => pat.append(h('option', { value: p.name }, p.name))); const w = h('input', { type: 'number', step: 'any', value: 5, style: { width: '70px' } });
      row('Load (kN/m)', pat, w, btn('Add', () => { apply(() => so.frames.forEach(f => m.loads.frame.push({ frame: f.id, pat: pat.value, dir: 'Gravity', w: +w.value })), `Gravity load added to ${so.frames.length} frames`); A().viewer.opts.showLoads = pat.value; A().dirtyAll(); }));
      const kind = h('select'); ['Column', 'Beam', 'Brace'].forEach(k => kind.append(h('option', { value: k }, k)));
      row('Type', kind, btn('Apply', () => apply(() => so.frames.forEach(f => { f.kind = kind.value; }), 'Frame type set')));
    }
    if (so.areas.length) {
      const sel = h('select'); m.shellSections.forEach(s => sel.append(h('option', { value: s.name }, s.name)));
      row('Shell sec.', sel, btn('Apply', () => apply(() => so.areas.forEach(a => { a.sec = sel.value; }), `Section ${sel.value} → ${so.areas.length} areas`)));
      const pat = h('select'); m.patterns.forEach(p => pat.append(h('option', { value: p.name }, p.name))); const q = h('input', { type: 'number', step: 'any', value: 2.5, style: { width: '70px' } });
      row('Load (kN/m²)', pat, q, btn('Add', () => { apply(() => so.areas.forEach(a => m.loads.area.push({ area: a.id, pat: pat.value, q: +q.value })), `Area load added to ${so.areas.length} areas`); A().viewer.opts.showLoads = pat.value; A().dirtyAll(); }));
    }
    if (so.nodes.length) row('Support', ...[['Fixed', [1, 1, 1, 1, 1, 1]], ['Pinned', [1, 1, 1, 0, 0, 0]], ['Roller Z', [0, 0, 1, 0, 0, 0]], ['Free', [0, 0, 0, 0, 0, 0]]].map(([l, r]) => btn(l, () => apply(() => so.nodes.forEach(n => { n.restraint = r.slice(); }), `${l} → ${so.nodes.length} joints`))));
    box.append(h('div', { class: 'btns' }, btn('Copy (Ctrl+C)', E.copy), btn('Move…', E.move), btn('Replicate…', E.replicate), btn('Delete', () => A().deleteSel(), 'dan')));
    void D; return box;
  };

  // ---------- snap & view controls (toolbar popover) ----------
  E.snapMenu = (anchor) => {
    const v = A().viewer, o = v.snapOpt; const pop = h('div', { class: 'popover' });
    [['grid', 'Grid intersections'], ['node', 'Joints'], ['mid', 'Midpoints'], ['quarter', '1/4 · 1/3 points'], ['gridline', 'Along grid lines (Plan)'], ['ortho', 'Ortho (F8)']].forEach(([k, l]) => pop.append(h('label', {}, h('input', { type: 'checkbox', checked: !!o[k], onchange: e => { o[k] = e.target.checked; v.dirty = true; A().updateToolbar(); } }), ' ' + l)));
    const r = anchor.getBoundingClientRect(); Object.assign(pop.style, { left: r.left + 'px', top: r.bottom + 4 + 'px' });
    document.querySelectorAll('.popover').forEach(p => p.remove()); document.body.append(pop);
    setTimeout(() => document.addEventListener('click', function cl(e) { if (!pop.contains(e.target)) { pop.remove(); document.removeEventListener('click', cl); } }), 0);
  };
})(typeof window !== 'undefined' ? window : globalThis);
