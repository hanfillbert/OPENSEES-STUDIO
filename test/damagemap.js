// D6: damage heatmap per story over time from stub hinge histories
global.window = globalThis;
require('../src/model.js'); require('../src/geom.js'); require('../src/matlib.js'); require('../src/hinge.js'); require('../src/analysis.js');
const OS = globalThis.OS; OS.h = () => null; OS.Dlg = {};
require('../src/tables.js'); require('../src/tables2.js'); require('../src/post2.js');
const assert = require('assert');
const ac = { IO: 0.01, LS: 0.02, CP: 0.025, a: 0.03, b: 0.05 };
const R = { model: {
  stories: [{ name: 'Base', z: 0 }, { name: 'L1', z: 3 }, { name: 'L2', z: 6 }],
  nodes: [[1, 0, 0, 0], [2, 0, 0, 3], [3, 5, 0, 3], [4, 0, 0, 6], [5, 5, 0, 6]],
  frames: [{ tag: 10, i: 1, j: 2 }, { tag: 11, i: 2, j: 3 }, { tag: 12, i: 2, j: 4 }, { tag: 13, i: 4, j: 5 }],
  hinges: [{ ele: 10, end: 'i', ac }, { ele: 11, end: 'i', ac }, { ele: 12, end: 'j', ac }, { ele: 13, end: 'i', ac: null }] },
  cases: {} };
const r = { caseType: 'TimeHistory', mon: { x: [0, 0.5, 1.0, 1.5], hingeHist: { i: [0, 2, 3], tp: [[0, 0, 0, 0], [0.005, -0.0125, 0.001, 0.003], [0.01, 0.03, 0.002, -0.045]], M: [[0, 0, 0, 0], [1, 1, 1, 1], [1, 1, 1, 1]] } } };
R.cases.TH = r;
const dm = OS.PostX.damageMap(R, r);
assert.deepStrictEqual(dm.stories, ['L1', 'L2']);
assert.deepStrictEqual(dm.t, [0, 1.0, 1.5]);
assert.deepStrictEqual(dm.count, [2, 2]);
// sample 1: L1 = max(0.005, 0.0125)/0.025 = 0.5 ; L2 = max(0.001/0.025, 0.003/0.03) = 0.1
assert(Math.abs(dm.v[1][0] - 0.5) < 1e-9 && Math.abs(dm.v[1][1] - 0.1) < 1e-9, JSON.stringify(dm.v));
// end: L1 = 0.03/0.025 = 1.2 (level C), L2 = 0.045/0.03 = 1.5 (no criteria → A)
assert(Math.abs(dm.v[2][0] - 1.2) < 1e-9 && Math.abs(dm.v[2][1] - 1.5) < 1e-9);
assert.strictEqual(dm.lv[2][0], 'C');
assert.strictEqual(OS.PostX.dmgColor(0), 'rgb(255,255,255)');
assert.strictEqual(OS.PostX.dmgColor(1), 'rgb(215,48,39)');
const t = OS.Tables.list.find(x => x.name === 'Damage per story over time').build({ m: {}, R, r });
assert.strictEqual(t.rows[0][0], 'L2'); assert.strictEqual(t.rows[1][t.head.length - 2], 1.2);
assert.strictEqual(OS.PostX.damageMap(R, { mon: {} }), null);
console.log('damagemap OK', JSON.stringify(dm.v));
