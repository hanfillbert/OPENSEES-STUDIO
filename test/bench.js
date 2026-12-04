// C5: closed-form verification benchmarks through the whole chain (model → analysis model → OpenSees → results)
global.window = globalThis;
for (const f of ['model', 'geom', 'matlib', 'hinge', 'analysis']) require('../src/' + f + '.js');
const OS = globalThis.OS, assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process'); OS.h = () => null; OS.Dlg = {};
require('../src/bench.js');
OS.RUNNER_PY = fs.readFileSync(__dirname + '/../src/runner.py', 'utf8');
let py = true; try { cp.execSync('python3 -c "import openseespy.opensees"', { stdio: 'ignore' }); } catch (e) { py = false; }
// the closed forms: B4 tends to the first-order value for small P and grows with P/Pcr
const B = OS.Bench.list; B.forEach(bm => { const M = bm.make(); const a = OS.buildAnalysis(OS.clone(M)); assert(a.elements.length > 0, bm.id); assert(isFinite(bm.exact(M)), bm.id); });
assert(B[3].exact() > B[0].exact() * 1.3, 'P-Δ amplification at 0.3·Pcr ≈ 1/(1−0.3)');
if (!py) { console.log('bench: models OK (OpenSeesPy not installed — runs skipped)'); process.exit(0); }
const rows = B.map(bm => { const M = bm.make(), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oss_bm_')), f = path.join(dir, 'b.py');
  fs.writeFileSync(f, OS.makePython ? OS.makePython(M).py : OS.RUNNER_PY.replace('__MODEL_JSON__', () => JSON.stringify(OS.buildAnalysis(M))));
  cp.execSync(`python3 ${f} --no-tests`, { cwd: dir, stdio: 'ignore', timeout: 120000 });
  return OS.Bench.row(bm, M, JSON.parse(fs.readFileSync(path.join(dir, 'b_results.json'), 'utf8'))); });
rows.forEach(r => console.log(r.join(' | ')));
rows.forEach(r => assert.strictEqual(r[7], 'PASS', r.join(' | ')));
console.log('bench OK');
