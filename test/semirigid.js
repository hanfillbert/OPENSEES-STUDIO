// F1: semi-rigid steel connections — power / Richard–Abbott curves, spring generation, and a softer frame with OpenSeesPy.
global.window = globalThis;
for (const f of ['model', 'geom', 'matlib', 'hinge', 'analysis']) require('../src/' + f + '.js');
const OS = globalThis.OS; OS.h = () => null; OS.Dlg = {};
for (const f of ['tables', 'tables2']) require('../src/' + f + '.js');
const assert = require('assert'), near = (a, b, tol, w) => assert(Math.abs(a - b) <= tol, `${w}: ${a} vs ${b}`), SR = OS.semiRigid;
const fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process');
// power model: at θ = θ0, M = Mu / 2^(1/n); n = 1 → Mu/2
near(SR.power(0.01, 10000, 100, 1), 50, 1e-9, 'power θ0, n 1'); near(SR.power(0.01, 10000, 100, 2), 100 / Math.SQRT2, 1e-9, 'power θ0, n 2');
assert(SR.power(1, 10000, 100, 1.5) < 100 && SR.power(1, 10000, 100, 1.5) > 98, 'tends to Mu');
// Richard–Abbott: Rkp = 0 equals the power model with M0 = Mu; large θ slope → Rkp
near(SR.ra(0.02, 10000, 0, 100, 1.5), SR.power(0.02, 10000, 100, 1.5), 1e-9, 'RA = power for Rkp 0');
near((SR.ra(1.01, 10000, 200, 100, 1.5) - SR.ra(1, 10000, 200, 100, 1.5)) / 0.01, 200, 0.5, 'RA slope → Rkp');
const pts = SR.points({ srK: 20000, srMu: 200, srN: 1.5 }); assert.strictEqual(pts.length, 3); near(pts[0][0], 0.005, 1e-12, 'θ1 = 0.5θ0');
assert(pts[0][1] / pts[0][0] > pts[1][1] / pts[1][0] && pts[1][1] < pts[2][1], 'concave, increasing');
assert.deepStrictEqual(SR.points({ srModel: 'points', srPts: '0.002 50; 0.01 120; 0.04 160' }), [[0.002, 50], [0.01, 120], [0.04, 160]]);
// steel frame: template with beams as WF400x200 and semi-rigid ends
const M = OS.templateModel({ nx: 1, ny: 1, ns: 1, walls: 'none', slab: 'SlabMembrane' }); OS.App = { M, undo: [] };
M.frames.filter(f => f.kind === 'Beam').forEach(f => { f.sec = 'WF400x200'; });
const wf = M.frameSections.find(s => s.name === 'WF400x200'); Object.assign(wf, { semiRigid: 'ya', srModel: 'power', srK: 20000, srMu: 150, srN: 1.5 });
M.cases = M.cases.filter(c => ['DEAD', 'SIDL', 'LIVE', 'GRAV-NL', 'PUSH-X'].includes(c.name)); Object.assign(M.cases.find(c => c.name === 'PUSH-X'), { dir: 'X', target: 0.01, steps: 60, pattern: 'Uniform' });
const a = OS.buildAnalysis(OS.clone(M)), nb = M.frames.filter(f => f.kind === 'Beam').length;
assert.strictEqual((a.semiRigid || []).length, 2 * nb, 'two springs per beam'); assert.strictEqual(a.elements.filter(e => e.role === 'semirigid').length, 2 * nb);
const t = OS.Tables.list.find(x => x.name === 'Semi-rigid steel connections (M–θ springs)').build({ m: M }); assert.strictEqual(t.rows.length, 2 * nb);
let py = true; try { cp.execSync('python3 -c "import openseespy.opensees"', { stdio: 'ignore' }); } catch (e) { py = false; }
if (!py) { console.log('semirigid: hand checks OK (OpenSeesPy not installed — run skipped)'); process.exit(0); }
OS.RUNNER_PY = fs.readFileSync(__dirname + '/../src/runner.py', 'utf8'); const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oss_sr_'));
const run = (Mx, tag) => { const f = path.join(dir, tag + '.py'); fs.writeFileSync(f, OS.RUNNER_PY.replace('__MODEL_JSON__', () => JSON.stringify(OS.buildAnalysis(OS.clone(Mx)))));
  cp.execSync(`python3 ${f} --cases=DEAD,SIDL,LIVE,GRAV-NL,PUSH-X --no-tests`, { cwd: dir, stdio: 'ignore', timeout: 300000 }); const r = JSON.parse(fs.readFileSync(path.join(dir, tag + '_results.json'), 'utf8')).cases['PUSH-X'];
  const st = Object.values(r.mon.stories).pop(), i = st.ux.findIndex(x => Math.abs(x) > 0.004); return { k: Math.abs(r.mon.V[i][0] / st.ux[i]), V: Math.max(...r.mon.V.map(v => Math.abs(v[0]))) }; };
const s1 = run(M, 'sr'), M0 = OS.clone(M); M0.frameSections.find(s => s.name === 'WF400x200').semiRigid = 'tidak'; const s0 = run(M0, 'rigid');
assert(s1.k < 0.95 * s0.k, `lateral stiffness lower with semi-rigid ends: ${s1.k.toFixed(0)} vs ${s0.k.toFixed(0)}`);
console.log(`semirigid: OK — K ${s1.k.toFixed(0)} vs ${s0.k.toFixed(0)} kN/m, Vmax ${s1.V.toFixed(1)} vs ${s0.V.toFixed(1)} kN`);
