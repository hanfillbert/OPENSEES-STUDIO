// F9: RC wall piers per ACI 318-19 §18.10 — geometry and strength by hand, then the checks with pier forces from a pushover (OpenSeesPy).
global.window = globalThis;
for (const f of ['model', 'geom', 'matlib', 'hinge', 'analysis', 'groups']) require('../src/' + f + '.js');
const OS = globalThis.OS; OS.h = () => null; OS.Dlg = {};
for (const f of ['tables', 'tables2']) require('../src/' + f + '.js');
const assert = require('assert'), near = (a, b, tol, w) => assert(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${w}: ${a} vs ${b}`);
const fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process');
const M = OS.templateModel({ nx: 1, ny: 1, ns: 3, walls: 'core', slab: 'SlabMembrane' }); OS.App = { M, undo: [] };
M.piers = [{ name: 'P1' }]; M.areas.filter(a => a.kind === 'Wall' && a.nodes.every(id => M.nodes.find(n => n.id === id).x === 0)).forEach(a => { a.pier = 'P1'; });
const ss = M.shellSections.find(s => s.name === 'Wall250'), fc = 30, fy = 420;
let w = OS.WallACI(M, null); assert.strictEqual(w.length, 1);
const lw = 6000, hw = (M.nodes.reduce((a, n) => Math.max(a, n.z), 0)) * 1000, ratio = hw / lw, ac = ratio <= 1.5 ? 0.25 : ratio >= 2 ? 0.17 : 0.25 - (ratio - 1.5) / 0.5 * 0.08;
near(w[0].lw, lw, 1e-9, 'lw'); near(w[0].hw, hw, 1e-9, 'hw'); near(w[0].ac, ac, 1e-12, 'αc');
near(w[0].phiVn, 0.75 * Math.min((ac * Math.sqrt(fc) + ss.rhoH * fy) * lw * 250, 0.83 * Math.sqrt(fc) * lw * 250) / 1000, 1e-12, 'φVn'); assert(w[0].minOK);
const t0 = OS.Tables.list.find(x => x.name === 'RC walls (ACI 318-19 §18.10)').build({ m: M }); assert.strictEqual(t0.rows.length, 1, 'table without results');
let py = true; try { cp.execSync('python3 -c "import openseespy.opensees"', { stdio: 'ignore' }); } catch (x) { py = false; }
if (!py) { console.log('wallaci: hand checks OK (OpenSeesPy not installed — run skipped)'); process.exit(0); }
M.cases = M.cases.filter(c => ['DEAD', 'SIDL', 'LIVE', 'GRAV-NL', 'PUSH-Y'].includes(c.name));
let push = M.cases.find(c => c.name === 'PUSH-Y'); if (!push) { push = Object.assign(OS.clone(M.cases.find(c => c.type === 'Pushover') || { type: 'Pushover', prev: 'GRAV-NL' }), { name: 'PUSH-Y' }); M.cases.push(push); }
Object.assign(push, { dir: 'Y', target: 0.005, steps: 50, pattern: 'Uniform' });
OS.RUNNER_PY = fs.readFileSync(__dirname + '/../src/runner.py', 'utf8'); const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oss_wall_'));
const f = path.join(dir, 'w.py'); fs.writeFileSync(f, OS.RUNNER_PY.replace('__MODEL_JSON__', () => JSON.stringify(OS.buildAnalysis(OS.clone(M)))));
cp.execSync(`python3 ${f} --cases=DEAD,SIDL,LIVE,GRAV-NL,PUSH-Y --no-tests`, { cwd: dir, stdio: 'ignore', timeout: 300000 });
const R = JSON.parse(fs.readFileSync(path.join(dir, 'w_results.json'), 'utf8')), r = R.cases['PUSH-Y'];
w = OS.WallACI(M, r); assert.strictEqual(w.length, 3, 'one row per story'); assert(w.every(x => x.Vu > 0 && x.Mu > 0), 'pier forces read');
assert(w[w.length - 1].Mu > w[0].Mu, 'base moment larger than the top story');
const t = OS.Tables.list.find(x => x.name === 'RC walls (ACI 318-19 §18.10)').build({ m: M, r }); assert.strictEqual(t.rows.length, 3);
console.log(`wallaci: OK — lw ${lw} mm, hw/lw ${ratio.toFixed(2)}, αc ${ac.toFixed(3)}, φVn ${w[0].phiVn.toFixed(0)} kN; base Vu ${w[w.length - 1].Vu.toFixed(0)} kN, Mu ${w[w.length - 1].Mu.toFixed(0)} kNm, edge stress ${w[w.length - 1].sig.toFixed(2)} MPa`);
