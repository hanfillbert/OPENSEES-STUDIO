// F9: diagonally reinforced coupling beam — ACI 318-19 §18.10.7.4 by hand, classification, and a yielding shear spring in a pushover (OpenSeesPy).
global.window = globalThis;
for (const f of ['model', 'geom', 'matlib', 'hinge', 'analysis']) require('../src/' + f + '.js');
const OS = globalThis.OS; OS.h = () => null; OS.Dlg = {};
for (const f of ['tables', 'tables2']) require('../src/' + f + '.js');
const assert = require('assert'), near = (a, b, tol, w) => assert(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${w}: ${a} vs ${b}`);
const fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process');
const M = OS.templateModel({ nx: 1, ny: 1, ns: 1, walls: 'none', slab: 'SlabMembrane' }); OS.App = { M, undo: [] };
const fc = M.materials.find(m => m.name === 'fc30').fc, fy = M.materials.find(m => m.name === 'BJTS420').fy;
const sec = { name: 'CB', shape: 'RectRC', mat: 'fc30', rebarMat: 'BJTS420', b: 400, h: 1200, cover: 40, nbH: 2, nbB: 3, dia: 19, tie: 10, behavior: 'Elastic', mod: { A: 1, I2: 0.35, I3: 0.35, J: 1 }, cbDiag: 'ya', cbAvd: 2000, cbDy: 100 };
M.frameSections.push(sec);
const q = OS.CouplingBeam(M, sec, 6), al = Math.atan(1000 / 6000);
near(q.alpha, al, 1e-12, 'α'); near(q.Vd, 2 * 2000 * fy * Math.sin(al) / 1000, 1e-12, 'Vd'); near(q.Vmax, 0.83 * Math.sqrt(fc) * 480000 / 1000, 1e-12, 'Vmax'); near(q.Vn, q.Vd, 1e-12, 'Vn = min');
assert(/beam/.test(q.cls) && OS.CouplingBeam(M, sec, 2).cls.startsWith('diagonal bars required') && OS.CouplingBeam(M, sec, 3).cls === 'diagonal or beam', 'classification by ln/h');
const big = OS.CouplingBeam(M, Object.assign({}, sec, { cbAvd: 1e5 }), 2); near(big.Vn, big.Vmax, 1e-12, 'cap 0.83√f′c·Acw');
M.frames.filter(f => f.kind === 'Beam').forEach(f => { f.sec = 'CB'; });
const a = OS.buildAnalysis(OS.clone(M)), links = (a.ebfLinks || []).filter(l => l.kind === 'coupling'); assert.strictEqual(links.length, 4, 'one spring per coupling beam');
let t = OS.Tables.list.find(x => x.name === 'Coupling beams (diagonal reinforcement)').build({ m: M }); assert.strictEqual(t.rows.length, 4);
let py = true; try { cp.execSync('python3 -c "import openseespy.opensees"', { stdio: 'ignore' }); } catch (x) { py = false; }
if (!py) { console.log('coupling: hand checks OK (OpenSeesPy not installed — run skipped)'); process.exit(0); }
Object.assign(M.frameSections.find(s => s.name === 'K400x400'), { behavior: 'Elastic', b: 800, h: 800 });
M.cases = M.cases.filter(c => ['DEAD', 'SIDL', 'LIVE', 'GRAV-NL', 'PUSH-X'].includes(c.name)); Object.assign(M.cases.find(c => c.name === 'PUSH-X'), { dir: 'X', target: 0.02, steps: 100, pattern: 'Uniform' });
OS.RUNNER_PY = fs.readFileSync(__dirname + '/../src/runner.py', 'utf8'); const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oss_cb_'));
const f = path.join(dir, 'cb.py'); fs.writeFileSync(f, OS.RUNNER_PY.replace('__MODEL_JSON__', () => JSON.stringify(OS.buildAnalysis(OS.clone(M)))));
cp.execSync(`python3 ${f} --cases=DEAD,SIDL,LIVE,GRAV-NL,PUSH-X --no-tests`, { cwd: dir, stdio: 'ignore', timeout: 300000 });
const R = JSON.parse(fs.readFileSync(path.join(dir, 'cb_results.json'), 'utf8')), r = R.cases['PUSH-X'], i = R.model.ebfLinks.findIndex(l => l.kind === 'coupling' && Math.abs(l.uy[2]) > 0.9);
const g = r.linkRot[i], gy = q.Vn / (q.Ks * 6); assert(g > 3 * gy, `coupling beam yields in shear: ${g} vs ${gy}`);
t = OS.Tables.list.find(x => x.name === 'Coupling beams (diagonal reinforcement)').build({ m: M, R, r }); assert(t.rows.some(x => x[11] > 0), 'rotation in the table');
const e = OS.Tables.list.find(x => x.name === 'EBF shear links: link rotation').build({ R, r }); assert.strictEqual(e.rows.length, 0, 'coupling beams not listed as EBF links');
console.log(`coupling: OK — α ${(al * 180 / Math.PI).toFixed(2)}°, Vn ${q.Vn.toFixed(1)} kN (cap ${q.Vmax.toFixed(0)}), shear rotation ${g.toFixed(4)} rad`);
