// DXF import: a 2-bay, 2-storey frame drawn with LINEs (beams drawn across the middle column), one wall as 3DFACE, units mm.
global.window = globalThis; for (const f of ['model', 'geom', 'matlib', 'hinge', 'analysis', 'importer']) require('../src/' + f + '.js');
const OS = globalThis.OS, assert = require('assert');
const L = []; const add = (...a) => L.push(...a.map(String));
add(0, 'SECTION', 2, 'HEADER', 9, '$INSUNITS', 70, 4, 0, 'ENDSEC', 0, 'SECTION', 2, 'ENTITIES');
const line = (lay, a, b) => add(0, 'LINE', 8, lay, 10, a[0], 20, a[1], 30, a[2], 11, b[0], 21, b[1], 31, b[2]);
[0, 6000, 12000].forEach(x => { line('KOLOM', [x, 0, 0], [x, 0, 4000]); line('KOLOM', [x, 0, 4000], [x, 0, 7500]); });
[4000, 7500].forEach(z => line('BALOK', [0, 0, z], [12000, 0, z]));       // one line over both bays → split at the middle column
add(0, '3DFACE', 8, 'DINDING', 10, 0, 20, 6000, 30, 0, 11, 6000, 21, 6000, 31, 0, 12, 6000, 22, 6000, 32, 4000, 13, 0, 23, 6000, 33, 4000);
add(0, 'TEXT', 8, '0', 1, 'note', 0, 'ENDSEC', 0, 'EOF');
const r = OS.Import.dxf(L.join('\n'), 'frame.dxf'), M = r.M;
const kinds = (k) => M.frames.filter(f => f.kind === k).length;
assert.strictEqual(kinds('Column'), 6); assert.strictEqual(kinds('Beam'), 4, r.report.join('\n')); assert.strictEqual(M.areas.length, 1); assert.strictEqual(M.areas[0].kind, 'Wall');
assert.deepStrictEqual(M.stories.map(s => s.elev), [0, 4, 7.5]); assert.strictEqual(M.nodes.filter(n => n.restraint[0]).length, 5);   // 3 column bases + 2 wall bases
const A = OS.buildAnalysis(M); assert(A.elements.length > 10); assert(!OS.modelChecks(M, A).some(c => c.level === 'error'), JSON.stringify(OS.modelChecks(M, A)));
console.log(r.report.join(' | ')); console.log('DXF import OK');
