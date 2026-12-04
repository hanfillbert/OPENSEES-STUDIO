// D2: torsional amplification Ax (SNI 1726 §7.8.4.3) from story displacements, and e·Ax applied by the automatic seismic loads.
global.window = globalThis;
for (const f of ['model', 'geom', 'matlib', 'hinge', 'analysis']) require('../src/' + f + '.js');
const OS = globalThis.OS; OS.h = () => null; OS.Dlg = {};
for (const f of ['tables', 'tables2']) require('../src/' + f + '.js');
const assert = require('assert'), near = (a, b, tol, w) => assert(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${w}: ${a} vs ${b}`);
// results stub: one level with four corner joints, X displacements 10, 10, 30, 30 mm → δmax/δavg = 30/20 = 1.5 → Ax = (1.5/1.2)² = 1.5625
const R = { model: { stories: [{ name: 'Base', z: 0 }, { name: 'L1', z: 4 }, { name: 'L2', z: 8 }], nodes: [[1, 0, 0, 4], [2, 6, 0, 4], [3, 0, 6, 4], [4, 6, 6, 4], [5, 0, 0, 8], [6, 6, 0, 8]] } };
const r = { disp: { 1: [0.010, 0, 0], 2: [0.010, 0, 0], 3: [0.030, 0, 0], 4: [0.030, 0, 0], 5: [0.02, 0, 0], 6: [0.021, 0, 0] } };
const ax = OS.torsionAx(R, r, 0); assert.strictEqual(ax.length, 2);
near(ax[0].ratio, 1.5, 1e-12, 'ratio'); near(ax[0].Ax, 1.5625, 1e-12, 'Ax'); assert.strictEqual(ax[1].Ax, 1, 'Ax ≥ 1');
r.disp[3] = [0.2, 0, 0]; const q2 = OS.torsionAx(R, r, 0)[0]; near(q2.Ax, Math.min(3, (q2.ratio / 1.2) ** 2), 1e-12, 'Ax formula');
OS.App = { M: null, undo: [] }; const t = OS.Tables.list.find(x => x.name === 'Torsional amplification Ax (SNI 1726 §7.8.4.3)').build({ R, r }); assert.strictEqual(t.rows.length, 4);
// e·Ax in the automatic equivalent lateral force
const M = OS.templateModel({ nx: 2, ny: 1, ns: 2, walls: 'none', slab: 'SlabMembrane' }); OS.App.M = M;
const p = M.patterns.find(q => q.name === 'EQX'); Object.assign(p, { auto: 'SNI 1726 §7.8', dir: 'X', ecc: 0.05 });
const e0 = OS.buildAnalysis(OS.clone(M)).autoSeismic[0].rows.find(q => q.story === 'Story1');
p.Ax = { Story1: 2 }; const e1 = OS.buildAnalysis(OS.clone(M)).autoSeismic[0].rows.find(q => q.story === 'Story1');
near(e1.e, 2 * e0.e, 1e-9, 'e doubled'); near(e1.Mz, 2 * e0.Mz, 1e-9, 'Mz doubled'); assert.strictEqual(e1.Ax, 2);
console.log(`torsionax: OK — Ax ${ax[0].Ax} at δmax/δavg 1.5; e ${e0.e} → ${e1.e} m with Ax 2`);
