// U6: context menu entries and the keyboard shortcut list (each listed key is handled in App.key).
global.window = globalThis;
for (const f of ['model', 'geom', 'matlib', 'hinge', 'analysis', 'diag', 'ctxmenu']) require('../src/' + f + '.js');
const OS = globalThis.OS, assert = require('assert'), fs = require('fs');
const src = fs.readFileSync(__dirname + '/../src/ui.js', 'utf8'), key = src.slice(src.indexOf('    key(e) {'), src.indexOf('    // ---------- files ----------'));
let n = 0;
OS.Ctx.KEYS.filter(([g]) => !/Mouse/.test(g)).forEach(([, list]) => list.forEach(([k]) => k.split(' / ').forEach(one => {
  const parts = one.split('+'), base = parts.pop(), kk = base === '?' ? "e.key === '?'" : base === 'Esc' ? "k === 'escape'" : base === 'PageUp' ? "k === 'pageup'" : base === 'PageDown' ? "k === 'pagedown'" : `k === '${base.toLowerCase()}'`;
  if (base === 'Esc' || base === 'Enter' || base === 'Delete' || /^Page/.test(base)) { assert(key.includes(kk.replace('Delete', 'delete')) || key.includes(`k === '${base.toLowerCase()}'`), one); n++; return; }
  const lines = key.split('\n').filter(l => l.includes(kk) && (parts.includes('Ctrl') ? /e\.ctrlKey &&/.test(l) : !/[^!]e\.ctrlKey &&/.test(l.replace(/!e\.ctrlKey/g, ''))) && (parts.includes('Shift') ? /e\.shiftKey/.test(l) : true));
  assert(lines.length, 'shortcut not handled: ' + one); n++;
})));
// context menu: mocked app
const M = OS.templateModel({ nx: 1, ny: 1, ns: 1, walls: 'none', slab: 'none' }), sel = new Set();
OS.App = { M, sel, mode: 'model', refreshSel() {}, viewer: {} }; OS.Dlg = {}; OS.Sel = { remember() {} };
const f = M.frames.find(q => q.kind === 'Column'), lab = it => it.filter(x => Array.isArray(x)).map(x => x[0] === '#' ? '#' + x[1] : x[0]);
const onF = lab(OS.Ctx.items({ o: f, t: 'frame' }));
assert(/^#Column .* on Story1/.test(onF[0]) && onF.includes('End releases…') && onF.includes('Delete') && onF.includes('Select all with section ' + f.sec), onF.join(' | '));
const empty = lab(OS.Ctx.items(null)); assert(empty.includes('Select all') && empty.includes('Run analysis…') && !empty.includes('Clear selection'));
OS.App.mode = 'post'; const pe = lab(OS.Ctx.items({ o: f, t: 'frame' })); assert(!pe.includes('Delete') && pe.includes('Hide'), 'post menu is read-only');
console.log(`ctxmenu: ${n} shortcuts handled, menus OK`);
