// H2: design D/C vs nonlinear performance — agreement categories, hinge / fiber levels per frame object, table, 3D values.
global.window = globalThis;
for (const f of ['model', 'geom', 'matlib', 'hinge', 'analysis']) require('../src/' + f + '.js');
const OS = globalThis.OS; OS.h = () => null; OS.Dlg = {};
for (const f of ['combogen', 'sectools', 'design', 'tables', 'tables2', 'designtables', 'dcperf']) require('../src/' + f + '.js');
const assert = require('assert'), DP = OS.DCPerf;

// ---- category truth table
assert.strictEqual(DP.category(0.8, 'A'), 0); assert.strictEqual(DP.category(0.8, 'IO'), 0);
assert.strictEqual(DP.category(1.2, 'B'), 1); assert.strictEqual(DP.category(1.2, 'IO'), 1);
assert.strictEqual(DP.category(1.2, 'LS'), 2); assert.strictEqual(DP.category(1.2, 'E'), 2);
assert.strictEqual(DP.category(0.9, 'LS'), 3); assert.strictEqual(DP.category(0.9, 'CP'), 4); assert.strictEqual(DP.category(1.0, 'E'), 4);
assert.strictEqual(DP.category(null, 'LS'), -1); assert.strictEqual(DP.category(0.5, null), -1);

// ---- model with synthetic results: linear combinations (design D/C) + a pushover with hinges and a fiber member
const M = OS.templateModel({ nx: 1, ny: 1, ns: 2, walls: 'none' });
OS.ComboGen.apply(M, { SDS: 0.8 }, null, true);
const a0 = OS.buildAnalysis(OS.clone(M)), n = 3, F = {};
a0.frames.forEach(f => { F[f.tag] = [-50, -50, -50, 10, 10, 10, 0, 0, 0, 0, 0, 0, 1, 1, 1, f.kind === 'Beam' ? -80 : 30, 20, f.kind === 'Beam' ? -90 : -30]; });
const ac = { IO: 0.01, LS: 0.02, CP: 0.03, a: 0.04, b: 0.06 };
const hinges = a0.frames.map(f => ({ ele: f.tag, end: 'i', kind: 'lumped', ac }));
const R = { model: { nodes: a0.nodes, frames: a0.frames, stories: a0.stories, hinges, secPost: a0.secPost }, nst: n, log: [], cases: {}, combos: {} };
M.combos.forEach(c => { R.combos[c.name] = { forces: { max: F, min: F } }; });
OS.App = { M, R, undo: [], sel: new Set() };
const des = DP.design(R); assert(des.size > 0, 'design D/C found');
des.forEach(d => assert(isFinite(d.dc) && d.dc > 0 && /ACI|AISC/.test(d.src)));
// θp: columns 0.025 (LS), beams 0 (A); one beam object gets 0.035 (CP)
const beamFid = a0.frames.find(f => f.kind === 'Beam').fid;
const hm = hinges.map((g, i) => { const f = a0.frames[i]; return f.kind === 'Column' ? 0.025 : f.fid === beamFid ? 0.035 : 0; });
R.cases['PUSH'] = { caseType: 'Pushover', hingeMax: hm, ok: true };
R.cases['DEAD'] = { caseType: 'LinearStatic', forces: { max: F } };
assert.strictEqual(DP.pickCase(R), 'PUSH');
const rows = DP.compute(R, 'PUSH'), by = new Map(rows.map(o => [o.fid, o]));
a0.frames.forEach(f => { const o = by.get(f.fid); assert(o, 'row for ' + f.fid); const want = f.kind === 'Column' ? 'LS' : f.fid === beamFid ? 'CP' : 'A'; assert.strictEqual(o.lv, want, f.fid);
  assert.strictEqual(o.cat, DP.category(des.get(f.fid) && des.get(f.fid).dc, want)); });
assert(by.get(a0.frames.find(f => f.kind === 'Column').fid).rem.some(s => /column/.test(s)), 'column remark');
// sorted worst agreement first
for (let i = 1; i < rows.length; i++) assert(rows[i - 1].cat >= rows[i].cat);

// ---- fiber member without hinges: εs ≥ εy → B, εc ≥ εcu → C
const fr0 = a0.frames[0], sp = R.model.secPost[fr0.sec] || {}; const ey = (sp.fy || 4.2e5) / (sp.Es || 2e8);
R.model.hinges = [];
R.cases['NL'] = { caseType: 'NonlinearStatic', snaps: [], fib: { [fr0.tag]: [0.0001, -0.0002, 0, 0, 1.5 * ey, -0.2 * ey] } };
let o = DP.nonlinear(R, R.cases['NL']).get(fr0.fid); assert.strictEqual(o.lv, 'B'); assert(Math.abs(o.es - 1.5) < 1e-9, 'εs/εy');
if (sp.mat === 'Concrete') { R.cases['NL'].fib[fr0.tag][1] = -1.1 * (sp.ecu || 0.003); o = DP.nonlinear(R, R.cases['NL']).get(fr0.fid); assert.strictEqual(o.lv, 'C'); assert(o.ec > 1); }
R.model.hinges = hinges;

// ---- table + registry + 3D values
const t = DP.table(R, 'DEAD'); assert.strictEqual(t.key, 'PUSH', 'falls back to the nonlinear case'); assert.strictEqual(t.rows.length, rows.length); assert(t.head.includes('Agreement'));
const e = OS.Tables.list.find(x => x.name === 'Design D/C vs nonlinear performance'); assert(e, 'table registered');
const tAll = e.build({ R }); assert.strictEqual(tAll.rows.length, DP.table(R, 'PUSH').rows.length + DP.table(R, 'NL').rows.length, 'one block per nonlinear case'); assert.strictEqual(tAll.rows[0][6], 'PUSH');
const m = DP.byTag(R, 'PUSH'); a0.frames.forEach(f => { const c = by.get(f.fid).cat; if (c >= 0) assert.strictEqual(m.get(f.tag), c + 0.5); });
assert.strictEqual(DP.table({ model: { frames: [] }, cases: {} }).rows.length, 0);
console.log('dcperf: categories', DP.CATS.map((c, k) => `${c[0]}=${rows.filter(r => r.cat === k).length}`).join(' '), '— OK');

// ---- report section on the real pushover fixture (when present): table + coloured 3D view + conclusion
const fs = require('fs'), fx = '/tmp/tp/run_results.json';
if (fs.existsSync(fx) && fs.existsSync('/tmp/tp/model.json')) {
  for (const f of ['xlsx', 'report3d', 'report']) require('../src/' + f + '.js');
  const M2 = JSON.parse(fs.readFileSync('/tmp/tp/model.json')), R2 = JSON.parse(fs.readFileSync(fx)); OS.App = { M: M2, R: R2, undo: [], sel: new Set() };
  const doc = OS.Report.build(M2, R2, { lang: 'en', figures: true, maxRows: 200 }), txt = JSON.stringify(doc);
  assert(/Design D\/C vs nonlinear performance — PUSH-X/.test(txt), 'report section'); console.log('report section: OK');
}
