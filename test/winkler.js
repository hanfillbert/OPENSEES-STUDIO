// D4: mat foundation on Winkler springs — springs per mesh joint with k = ks·A, total spring force = building weight, soil pressure table (OpenSeesPy).
global.window = globalThis;
for (const f of ['model', 'geom', 'matlib', 'hinge', 'analysis']) require('../src/' + f + '.js');
const OS = globalThis.OS; OS.h = () => null; OS.Dlg = {};
for (const f of ['tables', 'tables2']) require('../src/' + f + '.js');
const assert = require('assert'), near = (a, b, tol, w) => assert(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${w}: ${a} vs ${b}`);
const fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process');
const M = OS.templateModel({ nx: 1, ny: 1, ns: 1, walls: 'none', slab: 'SlabMembrane' }); OS.App = { M, undo: [] };
M.frameSections.forEach(s => { s.behavior = 'Elastic'; });
const base = M.nodes.filter(n => n.z === 0); base.forEach(n => { n.restraint = [0, 0, 0, 0, 0, 0]; });
const xs = [...new Set(base.map(n => n.x))].sort((a, b) => a - b), ys = [...new Set(base.map(n => n.y))].sort((a, b) => a - b);
M.shellSections.push({ name: 'Raft', kind: 'Slab', model: 'Shell', t: 600, mat: 'fc30', mod: 1, ks: 20000, qa: 150 });
OS.addArea(M, [OS.getNode(M, xs[0], ys[0], 0), OS.getNode(M, xs[1], ys[0], 0), OS.getNode(M, xs[1], ys[1], 0), OS.getNode(M, xs[0], ys[1], 0)], 'Raft', 'Slab');
M.settings.meshSize = 1.0; M.cases = [{ name: 'DEAD', type: 'LinearStatic', loads: [{ pat: 'Dead', sf: 1 }, { pat: 'SIDL', sf: 1 }] }];
const A = OS.buildAnalysis(OS.clone(M)), ww = A.winkler || []; assert(ww.length >= 36, 'springs at the mesh joints: ' + ww.length);
const Lx = xs[1] - xs[0], Ly = ys[1] - ys[0]; near(ww.reduce((a, w) => a + w.a, 0), Lx * Ly, 1e-9, 'tributary areas add up to the mat area'); near(ww[0].k, 20000 * ww[0].a, 1e-6, 'k = ks·A');
let py = true; try { cp.execSync('python3 -c "import openseespy.opensees"', { stdio: 'ignore' }); } catch (x) { py = false; }
if (!py) { console.log('winkler: build checks OK (OpenSeesPy not installed — run skipped)'); process.exit(0); }
OS.RUNNER_PY = fs.readFileSync(__dirname + '/../src/runner.py', 'utf8'); const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oss_wk_')), f = path.join(dir, 'w.py');
fs.writeFileSync(f, OS.RUNNER_PY.replace('__MODEL_JSON__', () => JSON.stringify(A))); cp.execSync(`python3 ${f} --cases=DEAD --no-tests`, { cwd: dir, stdio: 'ignore', timeout: 300000 });
const R = JSON.parse(fs.readFileSync(path.join(dir, 'w_results.json'), 'utf8')), r = R.cases.DEAD, d = r.disp.max || r.disp;
const F = ww.reduce((a, w) => a + w.k * Math.max(0, -d[w.node][2]), 0), W = Math.abs(((r.base || {}).max || r.base || [0, 0, 0])[2]);
near(F, W, 0.01, 'spring forces = vertical reaction'); assert(W > 100, 'building weight carried: ' + W);
const t = OS.Tables.list.find(x => x.name === 'Foundation soil pressure (Winkler springs)').build({ m: M, R, r }); assert.strictEqual(t.rows.length, 1);
near(t.rows[0][7], W / (Lx * Ly), 0.01, 'average pressure = W / A');
console.log(`winkler: OK — ${ww.length} springs; W ${W.toFixed(1)} kN, q avg ${t.rows[0][7]} kPa, q max ${t.rows[0][6]} kPa, settlement ${t.rows[0][5]} mm`);
