// D7: staged construction with a P-Δ check of the partly built structure (notional loads per stage)
global.window = globalThis;
for (const f of ['model', 'geom', 'matlib', 'hinge', 'analysis']) require('../src/' + f + '.js');
const OS = globalThis.OS; OS.h = () => null; OS.Dlg = {};
for (const f of ['xlsx', 'combogen', 'sectools', 'design', 'tables', 'tables2', 'designtables', 'report3d', 'report']) require('../src/' + f + '.js');
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process');
const M = OS.templateModel({ nx: 2, ny: 1, ns: 3, walls: 'none', slab: 'SlabMembrane' });
M.cases.push({ name: 'STAGE', type: 'LinearStatic', loads: [{ pat: 'Dead', sf: 1 }, { pat: 'SIDL', sf: 1 }], staged: 'ya', stagedPD: 'ya', stagedAlpha: 0.002 });
const A = OS.buildAnalysis(OS.clone(M));
OS.RUNNER_PY = fs.readFileSync(__dirname + '/../src/runner.py', 'utf8'); const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oss_spd_')), f = path.join(dir, 's.py');
fs.writeFileSync(f, OS.RUNNER_PY.replace('__MODEL_JSON__', () => JSON.stringify(A))); cp.execSync(`python3 ${f} --cases=STAGE --no-tests`, { cwd: dir, stdio: 'ignore', timeout: 300000 });
const R = JSON.parse(fs.readFileSync(path.join(dir, 's_results.json'), 'utf8')), r = R.cases.STAGE;
assert(r.ok, r.msg); const q = r.stagePD; assert(q && q.stages.length === 3, 'three stages above the base');
q.stages.forEach((sg, i) => assert.strictEqual(sg.stories.length, i + 1));
const last = q.stages[2], s1 = last.stories[0];
// P above story 1 = total gravity of all built levels = base reaction of the full staged run
const re = r.reac.max || r.reac, W = Object.values(re).reduce((a, v) => a + v[2], 0);
assert(Math.abs(s1.P - Math.abs(W)) / Math.abs(W) < 0.01, `P ${s1.P} vs W ${W}`);
// with V = α·P the coefficient reduces to θ = Δ / (α·h)
last.stories.forEach(x => { assert(Math.abs(x.thx - x.dx / (0.002 * x.h)) < 2e-3, JSON.stringify(x)); assert(x.thx > 0 && x.thy > 0); });
const t = OS.Tables.list.find(x => x.name === 'Staged construction: P-Δ of the partly built structure').build({ R });
assert.strictEqual(t.rows.length, 6);
const doc = OS.Report.build(M, R, { lang: 'id', figures: false, appendix: false, maxRows: 40 });
assert(doc.some(b => b.t === 'table' && /P-Δ struktur yang sebagian terbangun/.test(b.caption)), 'report section');
console.log('stagedpd OK', r.msg, JSON.stringify(last.stories.map(x => [x.name, x.P, x.thx, x.thy])));
