// Design tables (phase T3): ACI 318-19 §18.8 joint shear by hand, design combinations without Ω0 / service sets, every design table builds.
global.window = globalThis;
for (const f of ['model', 'geom', 'matlib', 'hinge', 'analysis']) require('../src/' + f + '.js');
const OS = globalThis.OS; OS.h = () => null; OS.Dlg = {};
for (const f of ['combogen', 'sectools', 'design', 'tables', 'tables2', 'designtables']) require('../src/' + f + '.js');
const assert = require('assert'), T = OS.Tables, DS = OS.Design;
const near = (a, b, tol, w) => assert(Math.abs(a - b) <= tol, `${w}: ${a} vs ${b}`);

// ---- joint shear: interior joint, column 500×500 continuous, beams 300×500 both sides with 3D16 top and bottom, d = 442 mm, f′c 30, fy 420
const As = 3 * Math.PI * 16 * 16 / 4, bm = s => ({ side: s, b: 300, AsT: As, AsB: As, d: 442, fy: 420, db: 16 });
const r = DS.jointShear({ bc: 500, hc: 500, fc: 30, beams: [bm(1), bm(-1)], continuous: true, beamCont: true, confined: true, lcA: 3.5, lcB: 4 });
const Tj = 2 * 1.25 * 420 * As / 1000, a = As * 525 / (0.85 * 30 * 300), Mpr = 2 * As * 525 * (442 - a / 2) / 1e6, Vcol = Mpr / 3.75;
near(r.T, Tj, 1e-9, 'T'); near(r.Mpr, Mpr, 1e-9, 'Mpr'); near(r.Vcol, Vcol, 1e-9, 'Vcol'); near(r.Vj, Tj - Vcol, 1e-9, 'Vj');
// Aj = 500 × min(500, 300 + 500) = 250 000 mm²; φVn = 0.85·20·0.083·√30·Aj
near(r.Aj, 250000, 0, 'Aj'); assert.strictEqual(r.cpsi, 20); near(r.phiVn, 0.85 * 20 * 0.083 * Math.sqrt(30) * 250000 / 1000, 1e-9, 'φVn');
assert(r.okDev, '500 ≥ 20·16');
// Table 18.8.4.3 coefficients (psi): continuous 20/15/15/12, not continuous 15/12/12/8
assert.deepStrictEqual([[1, 1], [1, 0], [0, 1], [0, 0]].map(([b, c]) => DS.jointCoef(true, b, c)), [20, 15, 15, 12]);
assert.deepStrictEqual([[1, 1], [1, 0], [0, 1], [0, 0]].map(([b, c]) => DS.jointCoef(false, b, c)), [15, 12, 12, 8]);
// top joint, one beam: lc = ½·4, coefficient 8; narrow column 300 < 20·19 = 380 → anchorage flag
const r2 = DS.jointShear({ bc: 300, hc: 300, fc: 30, beams: [Object.assign(bm(1), { db: 19 })], continuous: false, beamCont: false, confined: false, lcA: 0, lcB: 4 });
assert.strictEqual(r2.cpsi, 8); near(r2.Vcol, (As * 525 * (442 - a / 2) / 1e6) / 2, 1e-9, 'Vcol top'); assert(!r2.okDev); near(r2.be, 300, 0, 'be = bc');

// ---- model: 1×1 bay, 2 stories, generated combinations; synthetic results with every combination present
const M = OS.templateModel({ nx: 1, ny: 1, ns: 2, walls: 'none' });
OS.ComboGen.apply(M, { SDS: 0.8, service: true }, null, true);
const a0 = OS.buildAnalysis(OS.clone(M)), n = 3, F = {}; a0.frames.forEach(f => { F[f.tag] = [-50, -50, -50, 10, 10, 10, 0, 0, 0, 0, 0, 0, 1, 1, 1, f.kind === 'Beam' ? -80 : 30, 20, f.kind === 'Beam' ? -90 : -30]; });
const R = { model: { nodes: a0.nodes, frames: a0.frames, stories: a0.stories }, nst: n, log: [], cases: {}, combos: {} };
M.combos.forEach(c => { R.combos[c.name] = { forces: { max: F, min: F } }; });
OS.App = { M, R, undo: [], sel: new Set() }; OS.Post = { modalTable: () => ({ head: [], rows: [] }) };
T.st = { tick: new Set(), open: new Set(), pats: null, cases: null, combos: null, selOnly: false, story: '', q: '' };
const used = [...new Set(DS.loadSets(R).sets.map(s => s.key))];
assert(used.length && !used.some(k => /^Ω0|^S: |ENV-OMEGA0|ENV-SERVICE/.test(k)), 'design combos exclude Ω0 / service: ' + used.join(' | '));
assert(used.includes('ENV-STRENGTH'));
T.list.filter(t => t.group === 'Design').forEach(t => { const o = T.compute(t); assert(!/Could not build/.test(o.note || ''), t.name + ': ' + o.note); });
const jt = T.compute(T.list.find(t => /joint design summary/.test(t.name)));
assert.strictEqual(jt.rows.length, 8 * 2, 'joints at 2 levels × 4 columns × 2 directions');
assert(jt.rows.every(rw => rw[8] === 'no' && rw[9] === 'no'), 'corner joints: one beam each way, not confined');
assert(jt.rows.filter(rw => rw[7] === 'continuous').length === 8);
const fl = T.compute(T.list.find(t => /beam flexure envelope/.test(t.name))); assert.strictEqual(fl.rows.length, 8 * 3);
assert.strictEqual(fl.rows[0][2], 'I end'); assert.strictEqual(fl.rows[0][4], -80); assert.strictEqual(fl.rows[2][2], 'J end'); assert.strictEqual(fl.rows[2][4], -90);   // M3 at the first / last station of the member
console.log('design tables OK');
// steel beams: envelope rows with the peaks of the synthetic forces (compression 50 kN, |M3| 90 kNm, |V2| 10 kN)
M.frames.forEach(f => { if (f.kind === 'Beam') f.sec = 'WF400x200'; }); R.model.frames.forEach(f => { if (f.kind === 'Beam') f.sec = 'WF400x200'; });
const se = T.compute(T.list.find(t => /Steel beam envelope/.test(t.name)));
assert.strictEqual(se.rows.length, 8); assert.deepStrictEqual([se.rows[0][3], se.rows[0][7], se.rows[0][11]], [-50, -90, 10]);
assert(T.compute(T.list.find(t => /Steel frame design data per member/.test(t.name))).rows.every(rw => rw[5] === 1.5 && rw[7] === 1));   // BJ41 fy 250 → Ry 1.5, K = 1
console.log('steel envelope OK');
