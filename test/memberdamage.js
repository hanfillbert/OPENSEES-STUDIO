// C6: damage per member and per story — Park–Ang DI, hysteretic energy, residual plastic rotation, energy-weighted story / building DI
global.window = globalThis;
require('../src/model.js'); require('../src/geom.js'); require('../src/matlib.js'); require('../src/hinge.js'); require('../src/analysis.js');
const OS = globalThis.OS; OS.h = () => null; OS.Dlg = {};
require('../src/tables.js'); require('../src/tables2.js'); require('../src/post2.js');
const assert = require('assert'), near = (a, b, t, w) => assert(Math.abs(a - b) <= t, `${w}: ${a} vs ${b}`);
const ac = { IO: 0.01, LS: 0.02, CP: 0.025, a: 0.03, b: 0.05 };
const R = { model: { stories: [{ name: 'Base', z: 0 }, { name: 'L1', z: 3 }, { name: 'L2', z: 6 }],
  nodes: [[1, 0, 0, 0], [2, 0, 0, 3], [3, 5, 0, 3], [4, 0, 0, 6]],
  frames: [{ tag: 10, i: 1, j: 2, fid: 'C1', kind: 'Column', sec: 'K' }, { tag: 11, i: 2, j: 3, fid: 'B1', kind: 'Beam', sec: 'B' }, { tag: 12, i: 2, j: 4, fid: 'C2', kind: 'Column', sec: 'K' }],
  hinges: [{ ele: 10, end: 'i', ac }, { ele: 10, end: 'j', ac }, { ele: 11, end: 'i', ac }, { ele: 12, end: 'i', ac }] }, cases: {} };
// hinge 0: one full cycle θ 0 → 0.01 → 0 at M = 100 (E = 2·0.01·100 = 2 when going up at 100 and back at 100 with sign) ; others small
const tp = [[0, 0, 0, 0], [0.01, 0.002, 0.004, 0], [0.004, 0.002, 0.004, 0.001]], Mh = [[0, 0, 0, 0], [100, 50, 80, 0], [100, 50, 80, 10]];
const r = { mon: { x: [0, 1, 2], hingeHist: { i: [0, 1, 2], tp, M: Mh } }, residualDrift: { L1: 0.003, L2: 0.001 } }; R.cases.TH = r;
const sm = OS.PostX.hingeSummary(r, R.model.hinges), d = OS.PostX.memberDamage(R, r);
const c1 = d.members.find(o => o.fid === 'C1'); assert.strictEqual(c1.n, 2); near(c1.DI, Math.max(sm[0].DI, sm[1].DI), 1e-12, 'member DI = worst hinge');
near(c1.E, sm[0].E + sm[1].E, 1e-12, 'member energy'); near(c1.tres, 0.004, 1e-12, 'residual θp'); assert.strictEqual(c1.story, 'L1');
assert.strictEqual(d.members.find(o => o.fid === 'C2').story, 'L2');
const L1 = d.stories.find(q => q.story === 'L1'), ws = [0, 1, 2].reduce((a, i) => a + sm[i].E * sm[i].DI, 0) / [0, 1, 2].reduce((a, i) => a + sm[i].E, 0);
near(L1.DIw, ws, 1e-12, 'energy-weighted story DI'); assert.strictEqual(L1.resid, 0.003);
const all = sm.reduce((a, s) => a + s.E * s.DI, 0) / sm.reduce((a, s) => a + s.E, 0); near(d.DIg, all, 1e-12, 'building DI');
const t1 = OS.Tables.list.find(x => x.name === 'Damage per member (Park–Ang, energy, residual rotation)').build({ R, r }), t2 = OS.Tables.list.find(x => x.name === 'Damage per story and building (Park–Ang)').build({ R, r });
assert.strictEqual(t1.rows.length, 3); assert.strictEqual(t1.rows[0][0], 'C1'); assert.strictEqual(t2.rows[t2.rows.length - 1][0], 'Building'); assert.strictEqual(t2.rows[t2.rows.length - 1][6], 0.003);
console.log('memberdamage OK — DI C1', c1.DI.toFixed(3), 'story L1', L1.DIw.toFixed(3), 'building', d.DIg.toFixed(3));
