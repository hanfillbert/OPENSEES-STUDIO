// B4: soil springs PySimple1 / QzSimple1 / TzSimple1 as support-spring DOFs — model build and a gravity + pushover run with OpenSeesPy.
global.window = globalThis;
for (const f of ['model', 'geom', 'matlib', 'hinge', 'analysis']) require('../src/' + f + '.js');
const OS = globalThis.OS; OS.h = () => null; OS.Dlg = {};
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process');
const M = OS.templateModel({ nx: 1, ny: 1, ns: 1, walls: 'none', slab: 'SlabMembrane' }); OS.App = { M, undo: [] };
const D = (o) => Object.assign({ on: true, type: 'Linear', k: 0, fy: 0, b: 0, gap: 0 }, o);
M.links.push({ name: 'Soil', dofs: [D({ type: 'PySimple1', soil: 2, ult: 60, y50: 0.005, cd: 0.3 }), D({ type: 'PySimple1', soil: 2, ult: 60, y50: 0.005, cd: 0.3 }), D({ type: 'QzSimple1', soil: 1, ult: 3000, y50: 0.004, cd: 0 }), D({ k: 1e7 }), D({ k: 1e7 }), D({ k: 1e7 })] });
const base = M.nodes.filter(n => n.restraint && n.restraint.some(v => v)); base.forEach(n => { n.restraint = [0, 0, 0, 0, 0, 0]; n.spring = 'Soil'; });
M.cases = M.cases.filter(c => ['DEAD', 'SIDL', 'LIVE', 'GRAV-NL', 'PUSH-X'].includes(c.name)); Object.assign(M.cases.find(c => c.name === 'PUSH-X'), { dir: 'X', target: 0.02, steps: 100, pattern: 'Uniform' });
const a = OS.buildAnalysis(OS.clone(M)), py = a.uniax.filter(u => u.type === 'PySimple1'), qz = a.uniax.filter(u => u.type === 'QzSimple1');
assert(py.length >= 1 && qz.length >= 1, 'soil materials'); assert.deepStrictEqual(py[0].args, [2, 60, 0.005, 0.3, 0]); assert.deepStrictEqual(qz[0].args, [1, 3000, 0.004, 0, 0]);
// missing ult → warning, DOF dropped
const Mb = OS.clone(M); Mb.links.find(l => l.name === 'Soil').dofs[0].ult = 0; assert(OS.buildAnalysis(Mb).warnings.some(w => /PySimple1 needs ult/.test(w)));
let pyOk = true; try { cp.execSync('python3 -c "import openseespy.opensees"', { stdio: 'ignore' }); } catch (e) { pyOk = false; }
if (!pyOk) { console.log('soilsprings: build checks OK (OpenSeesPy not installed — run skipped)'); process.exit(0); }
OS.RUNNER_PY = fs.readFileSync(__dirname + '/../src/runner.py', 'utf8'); const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oss_soil_')), f = path.join(dir, 'm.py');
fs.writeFileSync(f, OS.RUNNER_PY.replace('__MODEL_JSON__', () => JSON.stringify(a))); cp.execSync(`python3 ${f} --cases=DEAD,SIDL,LIVE,GRAV-NL,PUSH-X --no-tests`, { cwd: dir, stdio: 'ignore', timeout: 300000 });
const R = JSON.parse(fs.readFileSync(path.join(dir, 'm_results.json'), 'utf8')), g = R.cases['GRAV-NL'], p = R.cases['PUSH-X'];
// gravity: settlement of the base joints downward and small against z50 (bearing side of QzSimple1)
const sNodes = a.links.filter(l => l.kind === 'spring').map(l => l.nodes[1]), uz = sNodes.map(t => (g.disp.max[t] || g.disp[t] || [0, 0, 0])[2]);
assert(uz.every(v => v < 0 && v > -0.004), 'gravity settlement on the bearing side: ' + uz.join(', '));
const Vmax = Math.max(...p.mon.V.map(v => Math.abs(v[0]))); assert(Vmax <= base.length * 60 * 1.001 && Vmax > 0.5 * base.length * 60, `base shear capped by Σpult: ${Vmax.toFixed(1)} ≤ ${base.length * 60}`);
console.log(`soilsprings: OK — settlement ${Math.min(...uz).toFixed(5)} m, Vmax ${Vmax.toFixed(1)} kN (Σpult ${base.length * 60})`);
