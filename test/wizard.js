// U2: workflow guide — step states follow the model and the results.
global.window = globalThis;
for (const f of ['model', 'geom', 'matlib', 'hinge', 'analysis']) require('../src/' + f + '.js');
const OS = globalThis.OS; OS.h = () => null; OS.Dlg = {};
for (const f of ['combogen', 'sectools', 'design', 'tables', 'tables2', 'designtables', 'wizard']) require('../src/' + f + '.js');
const assert = require('assert'), st = (M, R) => Object.fromEntries(OS.Wizard.steps(M, R).map(s => [s.key, s.state]));
// empty model
const E = OS.templateModel({ nx: 1, ny: 1, ns: 1, walls: 'none' }); E.frames = []; E.areas = []; E.nodes.forEach(n => { n.restraint = [0, 0, 0, 0, 0, 0]; });
let s = st(E, null); assert.strictEqual(s.geometry, 'todo'); assert.strictEqual(s.supports, 'todo'); assert.strictEqual(s.analysis, 'todo'); assert.strictEqual(s.report, 'todo');
// template with combinations: geometry, sections, supports done; seismic done after ComboGen + an auto pattern
const M = OS.templateModel({ nx: 1, ny: 1, ns: 2, walls: 'none' }); OS.ComboGen.apply(M, { SDS: 0.8, SD1: 0.5 }, null, true);
s = st(M, null); ['geometry', 'sections', 'supports'].forEach(k => assert.strictEqual(s[k], 'done', k));
M.patterns.find(p => p.name === 'EQX').auto = 'SNI 1726 §7.8'; assert.strictEqual(st(M, null).seismic, 'done');
// a missing section is flagged
M.frames[0].sec = 'NOPE'; assert.strictEqual(st(M, null).sections, 'warn'); M.frames[0].sec = M.frameSections[0].name;
// results with a failed case → analysis needs attention; all ok → done
OS.App = { M, R: null }; const R = { model: { frames: [] }, cases: { A: { ok: true }, B: { ok: false } }, combos: {} };
assert.strictEqual(st(M, R).analysis, 'warn'); R.cases.B.ok = true; assert.strictEqual(st(M, R).analysis, 'done'); assert.strictEqual(st(M, R).report, 'done');
assert(OS.Wizard.steps(M, R).every(x => x.act.length > 0 && x.detail), 'every step has actions and a reason');
console.log('wizard: OK');
