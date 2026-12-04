// X2: axial failure after shear failure (Elwood & Moehle 2005) and old RC joint shear springs (ASCE 41-17 γ table) — hand checks and a pushover with OpenSeesPy.
global.window = globalThis;
for (const f of ['model', 'geom', 'matlib', 'hinge', 'analysis']) require('../src/' + f + '.js');
const OS = globalThis.OS; OS.h = () => null; OS.Dlg = {};
for (const f of ['combogen', 'sectools', 'design', 'tables', 'tables2']) require('../src/' + f + '.js');
const assert = require('assert'), near = (a, b, tol, w) => assert(Math.abs(a - b) <= tol, `${w}: ${a} vs ${b}`);
const fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process');
// Δa/L = 0.04(1 + tan²65°)/(tan65° + P·s/(Ast·fyt·dc·tan65°)): P = 960 kN, s = 100, Ast = 2Ø10, fyt = 420, dc = 310 mm
const t = Math.tan(65 * Math.PI / 180), Ast = 2 * Math.PI * 25, k = 960e3 * 100 / (Ast * 420 * 310 * t);
near(OS.axialFailDrift(960e3, 100, Ast, 420, 310), 0.04 * (1 + t * t) / (t + k), 1e-12, 'axial failure drift');
assert(OS.axialFailDrift(960e3, 100, Ast, 420, 310) > OS.axialFailDrift(960e3, 300, Ast, 420, 310), 'wider tie spacing → smaller drift at axial failure');
assert(OS.axialFailDrift(0, 100, Ast, 420, 310) > 0.08 && OS.axialFailDrift(0, 100, Ast, 420, 310) < 0.11, 'P = 0: 0.04(1 + tan²θ)/tanθ');
// old frame: 2 × 1 bays, 1 story, weak ties, joint springs without hoops
const M = OS.templateModel({ nx: 2, ny: 1, ns: 1, walls: 'none', slab: 'SlabMembrane' });
const colSec = new Set(M.frames.filter(f => f.kind === 'Column').map(f => f.sec)), beamSec = new Set(M.frames.filter(f => f.kind === 'Beam').map(f => f.sec));
M.frameSections.forEach(s => { if (colSec.has(s.name)) Object.assign(s, { shearSpring: 'ya', sTie: 250, tie: 8, shNu: 0.1 }); if (beamSec.has(s.name)) Object.assign(s, { jointSpring: 'ya', jRho: 0 }); });
M.cases = M.cases.filter(c => c.type !== 'TimeHistory' && !/PUSH/.test(c.name));
M.cases.push({ name: 'PUSH-X', type: 'Pushover', prev: null, dir: 'X', target: 0.03, steps: 150, pattern: 'Uniform' });
OS.App = { M };
const a = OS.buildAnalysis(OS.clone(M));
const js = a.jointSprings || [], ss = a.shearSprings || [];
assert(ss.length === M.frames.filter(f => f.kind === 'Column').length, 'one shear spring per column');
assert(ss.every(s => s.adrift2 >= s.drift2 && s.adrift3 >= s.drift3 && s.ni && s.nj && s.dup), 'axial drift ≥ shear drift, nodes stored');
const types = js.reduce((o, j) => (o[j.type] = (o[j.type] || 0) + 1, o), {});
assert(js.length === 2 * M.frames.filter(f => f.kind === 'Beam').length, 'two joint springs per beam');
assert(types.knee > 0 && types.interior > 0, JSON.stringify(types));
js.forEach(j => { const g = { knee: 4, interior: j.withT ? 12 : 10, exterior: j.withT ? 8 : 6 }[j.type]; assert.strictEqual(j.gamma, g, 'γ ' + j.type);
  near(j.Vjn, 0.083 * g * Math.sqrt(j.fc) * j.Aj / 1000, 0.06, 'Vjn'); assert(j.gFail > j.g1 && j.gRes > j.gFail, 'backbone order'); });
let py = true; try { cp.execSync('python3 -c "import openseespy.opensees"', { stdio: 'ignore' }); } catch (e) { py = false; }
if (!py) { console.log('nonductile: hand checks OK (OpenSeesPy not installed — run skipped)'); process.exit(0); }
OS.RUNNER_PY = fs.readFileSync(__dirname + '/../src/runner.py', 'utf8');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oss_nd_')), f = path.join(dir, 'm.py');
fs.writeFileSync(f, OS.RUNNER_PY.replace('__MODEL_JSON__', () => JSON.stringify(a))); cp.execSync(`python3 ${f} --cases=PUSH-X --no-tests`, { cwd: dir, stdio: 'ignore', timeout: 300000 });
const R = JSON.parse(fs.readFileSync(path.join(dir, 'm_results.json'), 'utf8')), r = R.cases['PUSH-X'];
assert(r && r.springMax, 'springMax recorded'); assert.strictEqual(r.springMax.shear.length, ss.length); assert.strictEqual(r.springMax.joint.length, js.length);
const dmax = Math.max(...r.springMax.shear.map(v => Math.max(v[0], v[1]))); assert(dmax > 0.005, 'column drift tracked: ' + dmax);
assert(Math.max(...r.springMax.joint) > 0, 'joint angle tracked');
console.log(`nonductile: OK — joints ${JSON.stringify(types)}, max column drift ${dmax.toFixed(4)}, max joint γ ${Math.max(...r.springMax.joint).toExponential(2)}, first: ${JSON.stringify(r.mon.springFirst)}`);
// tables
OS.App.R = R; OS.App.undo = []; const tab = (n) => { const t = OS.Tables.list.find(x => x.name === n); return t.build({ m: M, R, r, sd: 'max' }); };
const t1 = tab('Joint shear spring definitions (old RC joints)'), t2 = tab('Shear-critical columns: shear and axial failure drifts'), t3 = tab('Non-ductile failure check: column shear / axial, joint shear');
assert.strictEqual(t1.rows.length, js.length); assert.strictEqual(t2.rows.length, ss.length); assert.strictEqual(t3.rows.length, js.length + ss.length);
assert(t3.rows.some(x => /joint/i.test(x[6])), 'joint failure flagged'); assert(/First reached: joint/.test(t3.note), t3.note);
console.log('nonductile tables: OK —', t3.rows.filter(x => x[6] !== 'OK').length, 'of', t3.rows.length, 'flagged');
// heavily loaded column with sparse ties: shear then axial failure flagged
const M2 = OS.clone(M); M2.frameSections.forEach(s => { if (colSec.has(s.name)) Object.assign(s, { sTie: 400, shNu: 0.5 }); if (beamSec.has(s.name)) s.jointSpring = 'tidak'; });
M2.cases.find(c => c.name === 'PUSH-X').target = 0.04; OS.App.M = M2;
const a2 = OS.buildAnalysis(OS.clone(M2)), f2 = path.join(dir, 'm2.py'); assert(!(a2.jointSprings || []).length);
fs.writeFileSync(f2, OS.RUNNER_PY.replace('__MODEL_JSON__', () => JSON.stringify(a2))); cp.execSync(`python3 ${f2} --cases=PUSH-X --no-tests`, { cwd: dir, stdio: 'ignore', timeout: 300000 });
const r2 = JSON.parse(fs.readFileSync(path.join(dir, 'm2_results.json'), 'utf8')).cases['PUSH-X'];
assert(r2.mon.springFirst.shear && r2.mon.springFirst.axial && r2.mon.springFirst.axial.x >= r2.mon.springFirst.shear.x, JSON.stringify(r2.mon.springFirst));
console.log('nonductile shear → axial: OK —', JSON.stringify(r2.mon.springFirst), 'axial drift limit', a2.shearSprings[0].adrift3);
