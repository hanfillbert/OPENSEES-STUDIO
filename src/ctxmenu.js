/* OpenSees Studio — U6: right-click context menu in the 3D / plan / elevation view and the keyboard shortcut list.
   A right click without dragging opens the menu (right-drag still orbits). On an object: it is selected (unless it is
   already part of the selection) and the menu offers what can be done with it; on empty space: selection and view commands. */
(function (G) {
  const OS = G.OS; const C = OS.Ctx = {};
  const A = () => OS.App, D = () => OS.Dlg;

  // every keyboard shortcut of the app (kept in step with App.key in ui.js; test/ctxmenu.js checks that each one is handled)
  C.KEYS = [
    ['File', [['Ctrl+N', 'New model'], ['Ctrl+O', 'Open model'], ['Ctrl+S', 'Save'], ['Ctrl+Shift+S', 'Save as'], ['Ctrl+Shift+F', 'Open run results']]],
    ['Edit', [['Ctrl+Z', 'Undo'], ['Ctrl+Y', 'Redo'], ['Ctrl+C', 'Copy selection'], ['Ctrl+V', 'Paste'], ['Ctrl+D', 'Replicate (repeat)'], ['Ctrl+R', 'Replicate…'], ['Ctrl+M', 'Move…'], ['Delete', 'Delete selection'], ['Ctrl+E', 'Interactive database'], ['Ctrl+T', 'Show tables']]],
    ['Select', [['Ctrl+A', 'Select all'], ['Ctrl+K', 'Invert selection'], ['Ctrl+J', 'Previous selection'], ['Ctrl+Q', 'Clear selection'], ['Esc', 'Cancel tool / clear selection'], ['H', 'Hide selection'], ['Ctrl+Shift+J', 'Show selection only'], ['Ctrl+Shift+A', 'Show all objects']]],
    ['View', [['F3', 'Fit view'], ['Z', 'Zoom to selection'], ['Shift+F2', 'Zoom in'], ['Shift+F3', 'Zoom out'], ['F10', 'Pan'], ['Ctrl+Shift+F1', 'Plan view…'], ['Ctrl+Shift+F2', 'Elevation view…'], ['Ctrl+Shift+F3', '3D view'], ['PageUp / PageDown', 'Story up / down (plan)'], ['F8', 'Ortho on / off (drawing)'], ['Enter', 'Close polygon (drawing)'], ['Ctrl+W', 'Display options'], ['Ctrl+L / Ctrl+Shift+L', 'Hide left / right panel'], ['Ctrl+U', 'Units']]],
    ['Analysis', [['F5', 'Run analysis'], ['F4', 'Model mode'], ['F6', 'Post-processing']]],
    ['Help', [['F1', 'Quick guide'], ['Ctrl+Shift+G', 'Workflow guide'], ['?', 'This list']]],
    ['Mouse (view)', [['Left click', 'Select (Shift / Ctrl adds)'], ['Left drag', 'Box select (left→right inside, right→left crossing)'], ['Double click', 'Edit the object'], ['Right click', 'Context menu'], ['Right drag', 'Orbit'], ['Middle drag / Shift+right drag', 'Pan'], ['Wheel', 'Zoom']]],
  ];
  C.shortcuts = () => {
    const h = OS.h, box = h('div', { style: { columns: '2', columnGap: '24px' } });
    C.KEYS.forEach(([g, list]) => box.append(h('div', { style: { breakInside: 'avoid', marginBottom: '10px' } }, h('h4', { style: { margin: '0 0 4px' } }, g),
      h('table', { class: 't', style: { width: '100%' } }, ...list.map(([k, w]) => h('tr', {}, h('td', { style: { fontFamily: 'inherit', textAlign: 'left', whiteSpace: 'normal' } }, w), h('td', { style: { textAlign: 'right', whiteSpace: 'normal' } }, h('kbd', {}, k))))))));
    D().open('Keyboard Shortcuts', box, null, '820px');
  };

  C.close = () => { const m = document.getElementById('ctxmenu'); if (m) m.remove(); document.removeEventListener('pointerdown', C._out, true); document.removeEventListener('keydown', C._esc, true); };
  C._out = (e) => { const m = document.getElementById('ctxmenu'); if (m && !m.contains(e.target)) C.close(); };
  C._esc = (e) => { if (e.key === 'Escape') { e.stopPropagation(); C.close(); } };

  // the menu entries: [label, fn, key] | '-' | ['#', heading]
  C.items = (hit) => {
    const App = A(), Dl = D(), M = App.M, post = App.mode === 'post', out = [], sel = App.sel;
    const view = [['Zoom to selection', () => C.zoomSel(), 'Z'], ['Fit view', () => App.viewer.fit(), 'F3'], ['Plan view…', () => Dl.pickPlan(), 'Ctrl+Shift+F1'], ['Elevation view…', () => Dl.pickElev(), 'Ctrl+Shift+F2'], ['3D view', () => App.viewer.setView('3D'), 'Ctrl+Shift+F3']];
    if (hit && hit.o) {
      const o = hit.o, t = hit.t; out.push(['#', OS.Diag ? OS.Diag.where(M, o.id).text : o.id]);
      if (!post) {
        if (t === 'frame') out.push(['Edit section ' + o.sec + '…', () => Dl.frameSections(o.sec)], ['Assign frame section…', () => Dl.assignFrameSection()], ['End releases…', () => Dl.assignReleases()], ['Frame loads…', () => Dl.assignFrameLoad()],
          ['Select all with section ' + o.sec, () => OS.Sel.apply(M.frames.filter(f => f.sec === o.sec).map(f => f.id), 'replace')]);
        else if (t === 'area') out.push(['Edit section ' + o.sec + '…', () => Dl.shellSections(o.sec)], ['Assign shell section…', () => Dl.assignShellSection()], ['Area loads…', () => Dl.assignAreaLoad()],
          ['Select all with section ' + o.sec, () => OS.Sel.apply(M.areas.filter(a => a.sec === o.sec).map(a => a.id), 'replace')]);
        else if (t === 'node') out.push(['Restraints…', () => Dl.assignRestraint()], ['Support springs…', () => Dl.assignSpring()], ['Joint loads…', () => Dl.assignNodalLoad()]);
        out.push('-', ['Copy', () => OS.Edit.copy(), 'Ctrl+C'], ['Move…', () => OS.Edit.move(), 'Ctrl+M'], ['Replicate…', () => Dl.replicate(), 'Ctrl+R'], ['Delete', () => App.deleteSel(), 'Delete']);
      }
      out.push('-', ['Hide', () => OS.Sel.hideSelected(), 'H'], ['Show selection only', () => OS.Sel.showSelectedOnly(), 'Ctrl+Shift+J'], ...view.slice(0, 1));
    } else {
      if (!post) out.push(['Paste', () => OS.Edit.paste(), 'Ctrl+V'], '-');
      out.push(['Select all', () => { OS.Sel.remember(); App.selectAll(); }, 'Ctrl+A'], ['Invert selection', () => OS.Sel.invert(), 'Ctrl+K'], ['Previous selection', () => OS.Sel.previous(), 'Ctrl+J']);
      if (sel.size) out.push(['Clear selection', () => OS.Sel.clear(), 'Ctrl+Q']);
      out.push('-', ['Show all objects', () => OS.Sel.showAll(), 'Ctrl+Shift+A'], ...view, '-');
      if (!post) out.push(['Undo', () => App.doUndo(), 'Ctrl+Z'], ['Redo', () => App.doRedo(), 'Ctrl+Y'], '-', ['Check model…', () => Dl.checkModel()], ['Run analysis…', () => Dl.runDialog(), 'F5']);
      else out.push(['Back to the model', () => App.setMode('model'), 'F4']);
      out.push(['Keyboard shortcuts…', () => C.shortcuts(), '?']);
    }
    return out;
  };

  C.open = (hit, cx, cy) => {
    C.close(); const App = A(), h = OS.h;
    if (hit && hit.o && !App.sel.has(hit.o.id)) { OS.Sel.remember(); App.sel.clear(); App.sel.add(hit.o.id); App.refreshSel(); }
    const m = h('div', { id: 'ctxmenu', class: 'dd', style: { display: 'block', position: 'fixed', left: cx + 'px', top: cy + 'px', zIndex: 80, minWidth: '240px', background: 'var(--panel, #fff)', border: '1px solid var(--line, #d6dce5)', boxShadow: '0 6px 18px rgba(0,0,0,.18)', padding: '4px 0', borderRadius: '4px' } });
    C.items(hit).forEach(it => {
      if (it === '-') m.append(h('hr'));
      else if (it[0] === '#') m.append(h('div', { class: 'grp', style: { textTransform: 'none', maxWidth: '360px' } }, it[1]));
      else m.append(h('button', { onclick: () => { C.close(); it[1](); } }, h('span', {}, it[0]), it[2] ? h('kbd', {}, it[2]) : ''));
    });
    document.body.append(m);
    const r = m.getBoundingClientRect(); // keep it on screen
    if (r.right > innerWidth - 4) m.style.left = Math.max(4, cx - r.width) + 'px';
    if (r.bottom > innerHeight - 4) m.style.top = Math.max(4, innerHeight - r.height - 4) + 'px';
    setTimeout(() => { document.addEventListener('pointerdown', C._out, true); document.addEventListener('keydown', C._esc, true); }, 0);
    return m;
  };

  C.zoomSel = () => { const ids = [...A().sel]; if (!ids.length) return A().viewer.fit(); OS.Diag.goTo(ids, { stay: true }); };
})(typeof window !== 'undefined' ? window : globalThis);
