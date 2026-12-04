// F3: composite sections — AISC 360-16 §I2 EIeff for CFT / SRC by hand, fiber areas, and a CFT column stronger than the hollow tube (OpenSeesPy).
global.window = globalThis;
for (const f of ['model', 'geom', 'matlib', 'hinge', 'analysis']) require('../src/' + f + '.js');
const OS = globalThis.OS; OS.h = () => null; OS.Dlg = {};
for (const f of ['tables', 'tables2']) require('../src/' + f + '.js');
const assert = require('assert'), near = (a, b, tol, w) => assert(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${w}: ${a} vs ${b}`);
const fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process');
const M = OS.templateModel({ nx: 1, ny: 1, ns: 1, walls: 'none', slab: 'SlabMembrane' }); OS.App = { M, undo: [] };
const fc = M.materials.find(m => m.type === 'Concrete'), Ec = fc.E;
M.frameSections.push({ name: 'CFT400', shape: 'Box', mat: 'BJ41', d: 400, b: 400, t: 12, behavior: 'Elastic', fillMat: fc.name });
// CFT hand: As = 400² − 376², Ac = 376², C3 = 0.45 + 3As/Ag
const As = 400 * 400 - 376 * 376, Ag = 160000, C3 = Math.min(0.9, 0.45 + 3 * As / Ag), Is = (400 ** 4 - 376 ** 4) / 12, Ic = 376 ** 4 / 12;
const p = OS.Composite.props(M, M.frameSections.find(s => s.name === 'CFT400'));
near(p.C, C3, 1e-12, 'C3'); near(p.EI3, (200000 * Is + C3 * Ec * Ic) * 1e-12, 1e-9, 'EIeff CFT (MN·m² in MPa·m⁴)'); near(p.EA, (200000 * As + Ec * 376 * 376) * 1e-6, 1e-9, 'EA');
// SRC: 600 × 600 RC with the WF400x200 inside
const rc = { name: 'SRC600', shape: 'RectRC', mat: fc.name, rebarMat: 'BJTS420', b: 600, h: 600, cover: 40, nbH: 4, nbB: 4, dia: 22, tie: 10, behavior: 'Elastic', encI: 'WF400x200' }; M.frameSections.push(rc);
const q = OS.Composite.props(M, rc), I = M.frameSections.find(s => s.name === 'WF400x200'), ip = OS.secProps(I);
const C1 = Math.min(0.7, 0.25 + 3 * (ip.A + q.Asr) / 0.36); near(q.C, C1, 1e-12, 'C1');
assert(q.EI3 > 200000 * ip.I3 && q.EI3 < 200000 * ip.I3 + Ec * 0.6 ** 4 / 12 + 200000 * 0.01, 'EIeff SRC bounded');
// fiber areas: SRC concrete + steel ≈ gross area
Object.assign(rc, { behavior: 'Fiber' }); M.frameSections.find(s => s.name === 'CFT400').behavior = 'Fiber';
const colIds = M.frames.filter(f => f.kind === 'Column').map(f => f.id); M.frames.filter(f => f.kind === 'Column').forEach((f, k) => { f.sec = k % 2 ? 'SRC600' : 'CFT400'; });
const a = OS.buildAnalysis(OS.clone(M)), sec = a.sections.find(x => x.name === 'SRC600');
const pa = (pp) => pp.kind === 'rect' ? (pp.y2 - pp.y1) * (pp.z2 - pp.z1) : Math.PI * (pp.ro ** 2 - pp.ri ** 2) * (pp.a2 - pp.a1) / 360;
const area = sec.patches.reduce((x, pp) => x + pa(pp), 0) + sec.fibers.reduce((x, f) => x + f[2], 0) - OS.rebarBars(rc).reduce((x, b) => x + b[2], 0) * 1e-6;
near(area, 0.36, 0.01, 'SRC fiber area (concrete cells without the I + steel I + cover)');
const cft = a.sections.find(x => x.name === 'CFT400'); assert(cft.patches.length === 5, 'tube walls + fill');
const t = OS.Tables.list.find(x => x.name === 'Composite sections (CFT / SRC)').build({ m: M }); assert.strictEqual(t.rows.length, 2);
let py = true; try { cp.execSync('python3 -c "import openseespy.opensees"', { stdio: 'ignore' }); } catch (e) { py = false; }
if (!py) { console.log('composite: hand checks OK (OpenSeesPy not installed — run skipped)'); process.exit(0); }
M.frames.filter(f => f.kind === 'Column').forEach(f => { f.sec = 'CFT400'; });
M.cases = M.cases.filter(c => ['DEAD', 'SIDL', 'LIVE', 'GRAV-NL', 'PUSH-X'].includes(c.name)); Object.assign(M.cases.find(c => c.name === 'PUSH-X'), { dir: 'X', target: 0.03, steps: 100, pattern: 'Uniform' });
OS.RUNNER_PY = fs.readFileSync(__dirname + '/../src/runner.py', 'utf8'); const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oss_cmp_'));
const run = (Mx, tag) => { const f = path.join(dir, tag + '.py'); fs.writeFileSync(f, OS.RUNNER_PY.replace('__MODEL_JSON__', () => JSON.stringify(OS.buildAnalysis(OS.clone(Mx)))));
  cp.execSync(`python3 ${f} --cases=DEAD,SIDL,LIVE,GRAV-NL,PUSH-X --no-tests`, { cwd: dir, stdio: 'ignore', timeout: 300000 }); const r = JSON.parse(fs.readFileSync(path.join(dir, tag + '_results.json'), 'utf8')).cases['PUSH-X']; return Math.max(...r.mon.V.map(v => Math.abs(v[0]))); };
const V1 = run(M, 'cft'), M0 = OS.clone(M); delete M0.frameSections.find(s => s.name === 'CFT400').fillMat; const V0 = run(M0, 'tube');
assert(V1 > 1.05 * V0, `CFT stronger than the hollow tube: ${V1.toFixed(1)} vs ${V0.toFixed(1)}`);
console.log(`composite: OK — C3 ${C3.toFixed(3)}, C1 ${C1.toFixed(3)}, Vmax CFT ${V1.toFixed(1)} vs tube ${V0.toFixed(1)} kN`);
