// Show Tables phase T: every table builds on a template model with a synthetic result set, and hand checks of a few.
global.window = globalThis;
for (const f of ['model', 'geom', 'matlib', 'hinge', 'analysis']) require('../src/' + f + '.js');
const OS = globalThis.OS; OS.h = () => null; OS.Dlg = {};
for (const f of ['combogen', 'sectools', 'design', 'tables', 'tables2']) require('../src/' + f + '.js');
const assert = require('assert'), T = OS.Tables;
const M = OS.templateModel({ nx: 1, ny: 1, ns: 2, walls: 'none' });
M.info = { project: 'Test', engineer: 'E' };
OS.ComboGen.apply(M, { system: 'RC-SMF', R: 8, Omega0: 3, Cd: 5.5, SDS: 0.8 }, null, true);
// synthetic results: 1×1 bay, 2 stories; joints at (0|6, 0|6, 0|4|7.5)
const nodes = [], st = [{ name: 'Base', z: 0 }, { name: 'Story1', z: 4 }, { name: 'Story2', z: 7.5 }]; let t = 1;
st.forEach(s => [[0, 0], [6, 0], [0, 6], [6, 6]].forEach(([x, y]) => nodes.push([t++, x, y, s.z])));
const disp = {}; nodes.forEach(n => { const k = n[3] === 0 ? 0 : n[3] === 4 ? 1 : 2, tw = n[1] === 6 ? 1.5 : 0.5; disp[n[0]] = [0.01 * k * tw, 0, 0, 0, 0, 0]; });
const R = { model: { nodes, frames: [{ tag: 1, i: 1, j: 5, fid: 'C1', sec: 'K400x400', kind: 'Column', L: 4 }], stories: st }, nst: 3, log: ['start', 'WARNING: something reduced', 'error: x failed'],
  cases: { EQX: { caseType: 'LinearStatic', disp: { max: disp }, forces: { max: { 1: [-100, -100, -100, 10, 10, 10, 0, 0, 0, 0, 0, 0, 0, 0, 0, 20, 0, -20] } } },
    MODAL: { caseType: 'Modal', modes: [{ mode: 1, T: 0.5, omega: 4 * Math.PI, Gx: 2, Gy: 0, Gz: 0, Mx: 40, My: 0, Mz: 0, Ux: 0.8, Uy: 0, Uz: 0, SumUx: 0.8, SumUy: 0, SumUz: 0 }, { mode: 2, T: 0.2, omega: 10 * Math.PI, Gx: 0, Gy: 1, Gz: 0, Mx: 0, My: 45, Mz: 0, Ux: 0.15, Uy: 0.9, Uz: 0, SumUx: 0.95, SumUy: 0.9, SumUz: 0 }] },
    RSX: { caseType: 'ResponseSpectrum' },
    TH: { caseType: 'TimeHistory', pfa: { Base: 0.3, Story1: 0.6, Story2: 0.9 }, jointPeak: { vel: { 5: [0.5, 0.1, 0] }, velAbs: { 5: [0.6, 0.1, 0] }, acc: { 5: [3, 0, 0] }, accAbs: { 5: [5, 0, 0] } } } }, combos: {} };
OS.App = { M, R, undo: [], sel: new Set() }; OS.Post = { modalTable: () => ({ head: [], rows: [] }) };
T.st = { tick: new Set(), open: new Set(), pats: null, cases: null, combos: null, selOnly: false, story: '', q: '' };
const get = (n, cases) => { T.st.cases = cases || null; const t = T.list.find(x => x.name === n); assert(t, 'no table ' + n); return T.compute(t); };
T.list.forEach(t => { const o = T.compute(t); assert(!/Could not build/.test(o.note || ''), t.name + ': ' + o.note); assert(t.cat, 'category of ' + t.name); });
assert(T.list.length >= 100, 'tables: ' + T.list.length);
// project information and seismic data
assert.deepStrictEqual(get('Project information').rows[1], ['Project', 'Test']);
assert.deepStrictEqual(get('Seismic design data (SNI 1726 / ASCE 7-16)').rows.slice(1, 4), [['R', 8], ['Ω0', 3], ['Cd', 5.5]]);
// RS function: T0 = 0.2·0.5/0.8 = 0.125 s, Ts = 0.625 s
const rs = get('Functions: response spectrum').rows[0]; assert.strictEqual(rs[4], 0.125); assert.strictEqual(rs[5], 0.625);
// story max / avg: Story2 ux = 0.02·{0.5,1.5} → max 0.03, avg 0.02, ratio 1.5
const ma = get('Story max / avg displacements', ['EQX']).rows.find(r => r[2] === 'Story2'); assert.strictEqual(ma[4], 0.03); assert.strictEqual(ma[5], 0.02); assert.strictEqual(ma[6], 1.5);
// joint drift of joint 10 (6,0,7.5): (0.03 − 0.015)/3.5
const jd = get('Joint drifts', ['EQX']).rows.find(r => r[3] === 10); assert.strictEqual(jd[9], +(0.015 / 3.5).toPrecision(6));
// element forces: 3 stations of column C1, P = −100 kN, M3 20 → −20
const ef = get('Element forces: columns', ['EQX']).rows; assert.strictEqual(ef.length, 3); assert.deepStrictEqual(ef.map(r => r[6]), [0, 2, 4]); assert.deepStrictEqual(ef.map(r => r[12]), [20, 0, -20]);
// time history
const ja = get('Joint accelerations: absolute', ['TH']).rows; assert.deepStrictEqual(ja[0].slice(2), [5, 0, 0, 4, 'Story1', 5, 0, 0]);
const pf = get('Story accelerations (peak floor acceleration)', ['TH']).rows; assert.deepStrictEqual(pf[0].slice(2), ['Story2', 7.5, 0.9, 8.829, 3]);
// modal: load participation = cumulative mass ratio; RS modal amplitude Γ·Sa·g·scale/ω²
assert.deepStrictEqual(get('Modal load participation ratios').rows.map(r => r[2]), [95, 90, 0]);
const sc = M.cases.find(c => c.name === 'RSX').scale; assert.strictEqual(sc, 0.125);
const rm = get('Response spectrum modal information').rows[0], Sa = rm[4];   // T = 0.5 s on the plateau: Sa = SDS = 0.8
assert.strictEqual(Sa, 0.8); assert.strictEqual(rm[5], +(0.8 * 9.81 * 0.125).toPrecision(6)); assert.strictEqual(rm[6], +(2 * 0.8 * 9.81 * 0.125 / (16 * Math.PI ** 2)).toPrecision(6));
// messages flagged
assert.deepStrictEqual(get('Analysis messages').rows.map(r => r[2]), ['', 'warning', 'ERROR']);
// bar sizes, connectivity, restraints
assert.deepStrictEqual(get('Reinforcing bar sizes').rows.find(r => r[0] === 'D19'), ['D19', 19, 283.5, 2.226]);
assert.strictEqual(get('Column object connectivity').rows.length, 8); assert.strictEqual(get('Joint assignments: restraints').rows.length, 4);
// material list by story equals the take-off total
const tot = get('Material quantities (take-off)').rows.reduce((a, r) => a + r[6], 0), byS = get('Material list by story').rows.reduce((a, r) => a + r[3], 0);
assert(Math.abs(tot - byS) < 0.01, tot + ' vs ' + byS);
console.log('tables (phase T1–T2) OK:', T.list.length, 'tables');
