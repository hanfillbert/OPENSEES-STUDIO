// B5: buckling-restrained brace (truss with the yielding core, KF) — build checks and a pushover with OpenSeesPy (strength ≈ frame + Fy·Asc·cosθ).
global.window = globalThis;
for (const f of ['model', 'geom', 'matlib', 'hinge', 'analysis']) require('../src/' + f + '.js');
const OS = globalThis.OS; OS.h = () => null; OS.Dlg = {};
for (const f of ['tables', 'tables2']) require('../src/' + f + '.js');
const assert = require('assert'), near = (a, b, tol, w) => assert(Math.abs(a - b) <= tol, `${w}: ${a} vs ${b}`);
const fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process');
const M = OS.templateModel({ nx: 1, ny: 1, ns: 1, walls: 'none', slab: 'SlabMembrane' }); OS.App = { M, undo: [] };
M.frameSections.push({ name: 'BRB1', shape: 'Box', mat: 'BJ41', d: 150, b: 150, t: 10, behavior: 'Truss', brb: 'ya', brbAsc: 1500, brbKF: 1.5, brbLc: 0.7, brbOmega: 1.4, brbBeta: 1.1 });
const n0 = M.nodes.find(n => n.z === 0 && n.x === 0 && n.y === 0), top = M.nodes.filter(n => n.z > 0 && n.y === 0 && n.x > 0).sort((a, b) => a.x - b.x)[0];
M.frames.push({ id: 'brb1', i: n0.id, j: top.id, sec: 'BRB1', kind: 'Brace' });
M.cases = M.cases.filter(c => ['DEAD', 'SIDL', 'LIVE', 'GRAV-NL', 'PUSH-X'].includes(c.name)); Object.assign(M.cases.find(c => c.name === 'PUSH-X'), { dir: 'X', target: 0.01, steps: 100, pattern: 'Uniform' });
const a = OS.buildAnalysis(OS.clone(M)), b = (a.brbs || [])[0]; assert(b, 'BRB built');
const el = a.elements.find(e => e.tag === b.ele); near(el.A, 1500e-6, 1e-12, 'truss area = Asc'); const L = Math.hypot(top.x, top.z); near(b.L, L, 1e-3, 'L');
const um = a.uniax.find(u => u.tag === el.mat); assert(um && Math.abs(um.args[1] - 1.5 * 200000 * 1000) < 1, 'E × KF in the core material: ' + JSON.stringify(um));
let py = true; try { cp.execSync('python3 -c "import openseespy.opensees"', { stdio: 'ignore' }); } catch (e) { py = false; }
if (!py) { console.log('brb: build checks OK (OpenSeesPy not installed — run skipped)'); process.exit(0); }
OS.RUNNER_PY = fs.readFileSync(__dirname + '/../src/runner.py', 'utf8'); const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oss_brb_'));
const run = (Mx, tag) => { const f = path.join(dir, tag + '.py'); fs.writeFileSync(f, OS.RUNNER_PY.replace('__MODEL_JSON__', () => JSON.stringify(OS.buildAnalysis(OS.clone(Mx)))));
  cp.execSync(`python3 ${f} --cases=DEAD,SIDL,LIVE,GRAV-NL,PUSH-X --no-tests`, { cwd: dir, stdio: 'ignore', timeout: 300000 }); return JSON.parse(fs.readFileSync(path.join(dir, tag + '_results.json'), 'utf8')); };
const R1 = run(M, 'brb'), M0 = OS.clone(M); M0.frames = M0.frames.filter(f => f.id !== 'brb1'); const R0 = run(M0, 'nobrb');
const r1 = R1.cases['PUSH-X'], r0 = R0.cases['PUSH-X'], Vend = (r) => Math.abs(r.mon.V[r.mon.V.length - 1][0]);
const fy = M.materials.find(m => m.name === 'BJ41').fy, Py = fy * 1500 / 1000, cos = top.x / L;
assert(r1.brbDef && r1.brbDef[0][0] > 0, 'BRB elongation recorded');
const n = R1.nst, i = R1.model.order.frames.indexOf(b.ele), Nb = r1.snaps[r1.snaps.length - 1].frc[i * 6 * n];
assert(Nb > Py && Nb < 1.15 * Py, `BRB force after yield ≈ Fy·Asc: ${Nb} vs ${Py}`);
const dV = Vend(r1) - Vend(r0); assert(dV > 0.6 * Py * cos, `the BRB adds base shear: ${dV.toFixed(1)}`);
OS.App.R = R1; const t = OS.Tables.list.find(x => x.name === 'Buckling-restrained braces: core strain and adjusted strengths').build({ R: R1, r: r1 });
assert.strictEqual(t.rows.length, 1); near(t.rows[0][7], 1.4 * Py, 1e-6, 'Tmax'); near(t.rows[0][8], 1.1 * 1.4 * Py, 1e-6, 'Cmax'); assert(t.rows[0][13] > 1, 'BRB yielded');
console.log(`brb: OK — N ${Nb} kN (Py ${Py}), ΔV ${dV.toFixed(1)} kN, core strain ${t.rows[0][11]} %, ductility ${t.rows[0][13]}`);
