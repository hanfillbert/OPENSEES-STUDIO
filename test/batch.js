// C3 / C4: Latin-hypercube Monte Carlo and parametric batch — sampling, model variants, exported scripts run with run_all.py,
// summary loaded back, statistics and rank-correlation sensitivity
global.window = globalThis;
for (const f of ['model', 'xlsx', 'geom', 'matlib', 'hinge', 'analysis']) require('../src/' + f + '.js');
const OS = globalThis.OS, assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process'); OS.h = () => null; OS.Dlg = {};
for (const f of ['tables', 'tables2', 'batch']) require('../src/' + f + '.js');
const B = OS.Batch;
// inverse normal and LHS: one sample per stratum, reproducible with the seed
assert(Math.abs(B.zInv(0.975) - 1.959964) < 1e-5 && Math.abs(B.zInv(0.5)) < 1e-12);
const v = { key: 'u', dist: 'uniform', lo: 0, hi: 1 }, s = B.lhs([v], 10, 7).map(x => x.u);
assert.deepStrictEqual(s.map(x => Math.floor(x * 10)).sort((a, b) => a - b), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], 'one per stratum');
assert.deepStrictEqual(B.lhs([v], 10, 7), B.lhs([v], 10, 7));
const ln = B.lhs([{ key: 'f', dist: 'lognormal', median: 1, beta: 0.2 }], 400, 3).map(x => Math.log(x.f)), mu = ln.reduce((a, b) => a + b) / ln.length, sd = Math.sqrt(ln.reduce((a, b) => a + (b - mu) ** 2, 0) / (ln.length - 1));
assert(Math.abs(mu) < 0.01 && Math.abs(sd - 0.2) < 0.01, `lognormal ${mu} ${sd}`);
// variants
const M = OS.templateModel({ nx: 1, ny: 1, ns: 2, walls: 'none', slab: 'SlabMembrane' }); OS.App = { M, undo: [] };
const c0 = M.materials.find(m => m.type === 'Concrete'), r0 = M.materials.find(m => m.type === 'Rebar');
const vv = B.apply(M, { fcF: 0.81, fyF: 1.1, zeta: 0.03, 'sec:K400x400.b': 450, 'case:PUSH-X.target': 0.01 }).M;
const c1 = vv.materials.find(m => m.name === c0.name); assert(Math.abs(c1.fc - c0.fc * 0.81) < 1e-6 && Math.abs(c1.E - Math.round(c0.E * 0.9)) <= 1);
assert(Math.abs(vv.materials.find(m => m.name === r0.name).fy - r0.fy * 1.1) < 1e-6); assert.strictEqual(vv.frameSections.find(q => q.name === 'K400x400').b, 450);
assert.strictEqual(vv.cases.find(q => q.name === 'NLTHA-X').damping, 0.03); assert.strictEqual(vv.cases.find(q => q.name === 'PUSH-X').target, 0.01); assert.strictEqual(c0.fc, M.materials.find(m => m.type === 'Concrete').fc, 'original untouched');
assert(B.apply(M, { 'sec:NOPE.b': 1 }).rep.length === 1);
// mass factor reaches the analysis masses
OS.RUNNER_PY = fs.readFileSync(__dirname + '/../src/runner.py', 'utf8');
const getA = py => JSON.parse(py.match(/'''([\s\S]*?)'''/)[1]);
const m1 = B.apply(M, { massF: 1.2 }).M, a1 = getA(B.script(m1, ['DEAD'])), a0 = getA(B.script(OS.clone(M), ['DEAD'])), k = Object.keys(a0.masses)[0];
const mv = x => Array.isArray(x) ? x[0] : x; assert(Math.abs(mv(a1.masses[k]) - 1.2 * mv(a0.masses[k])) < 1e-9, 'mass × 1.2');
// statistics and sensitivity
const st = B.stats([1, 2, 3, 4, 5]); assert.strictEqual(st.p50, 3); assert(Math.abs(st.sd - Math.sqrt(2.5)) < 1e-12);
assert.strictEqual(B.spearman([1, 2, 3, 4], [10, 20, 30, 40]), 1); assert.strictEqual(B.spearman([1, 2, 3, 4], [4, 3, 2, 1]), -1);
// end to end: 4 runs (stiffer / weaker concrete) of a short pushover, exported and run with the Python driver
let py = true; try { cp.execSync('python3 -c "import openseespy.opensees"', { stdio: 'ignore' }); } catch (e) { py = false; }
if (!py) { console.log('batch: unit checks OK (OpenSeesPy not installed — run skipped)'); process.exit(0); }
M.frameSections.forEach(q => { if (q.shape === 'RectRC') q.behavior = 'Fiber'; }); Object.assign(M.cases.find(q => q.name === 'PUSH-X'), { target: 0.01, steps: 40 });
const plan = B.plan(M, { kind: 'table', table: 'fcF\tmassF\n0.6\t1\n0.8\t1\n1.0\t1\n1.4\t1', cases: 'DEAD, PUSH-X' });
assert.deepStrictEqual(plan.params, ['fcF', 'massF']); assert.strictEqual(plan.runs.length, 4);
(async () => {
  const z = B.exportZip(M, plan), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oss_bt_')); fs.writeFileSync(path.join(dir, 'b.zip'), Buffer.from(await z.blob.arrayBuffer()));
  cp.execSync(`python3 -c "import zipfile; zipfile.ZipFile('b.zip').extractall('.')"`, { cwd: dir });
  cp.execSync('python3 run_all.py 2', { cwd: dir, stdio: 'ignore', timeout: 600000 });
  const bt = B.load(M, fs.readFileSync(path.join(dir, 'batch_summary.json'), 'utf8'));
  assert.strictEqual(bt.runs.length, 4); bt.runs.forEach(r => assert(r.edp && r.edp['PUSH-X'] && r.edp['PUSH-X'].V > 0, JSON.stringify(r)));
  const V = bt.runs.map(r => r.edp['PUSH-X'].V); assert(V[3] > V[0], 'stronger concrete → larger pushover base shear ' + V);
  const t1 = OS.Tables.list.find(x => x.name === 'Batch runs: inputs and responses').build({ m: M }), t2 = OS.Tables.list.find(x => x.name === 'Batch statistics').build({ m: M }), t3 = OS.Tables.list.find(x => x.name === 'Batch sensitivity (rank correlation)').build({ m: M });
  assert.strictEqual(t1.rows.length, 8); assert(t2.rows.some(r => r[0] === 'PUSH-X' && /base shear/.test(r[1])));
  const sens = t3.rows.find(r => r[0] === 'PUSH-X' && /base shear/.test(r[1])); assert(sens[2] > 0.5, 'ρs(fcF, V) positive ' + sens[2]);
  console.log('batch OK — pushover Vmax for fcF 0.6…1.4:', V.map(x => x.toFixed(0)).join(', '));
})().catch(e => { console.error(e); process.exit(1); });
