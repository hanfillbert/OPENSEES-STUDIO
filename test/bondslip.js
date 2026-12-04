// B3: bond-slip at column bases (Bond_SP01 in a zeroLengthSection) — Sy by hand, model build, and a pushover with OpenSeesPy (softer start, same strength order).
global.window = globalThis;
for (const f of ['model', 'geom', 'matlib', 'hinge', 'analysis']) require('../src/' + f + '.js');
const OS = globalThis.OS; OS.h = () => null; OS.Dlg = {};
for (const f of ['tables', 'tables2']) require('../src/' + f + '.js');
const assert = require('assert'), near = (a, b, tol, w) => assert(Math.abs(a - b) <= tol, `${w}: ${a} vs ${b}`);
const fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process');
const M = OS.templateModel({ nx: 1, ny: 1, ns: 1, walls: 'none', slab: 'SlabMembrane' }); OS.App = { M, undo: [] };
const colSec = new Set(M.frames.filter(f => f.kind === 'Column').map(f => f.sec)), cs = M.frameSections.find(s => colSec.has(s.name));
cs.bondSlip = 'ya'; M.cases = M.cases.filter(c => ['DEAD', 'SIDL', 'LIVE', 'GRAV-NL', 'PUSH-X'].includes(c.name));
Object.assign(M.cases.find(c => c.name === 'PUSH-X'), { dir: 'X', target: 0.02, steps: 100, pattern: 'Uniform' });
const a = OS.buildAnalysis(OS.clone(M)), bs = a.bondSlip || [], ncol = M.frames.filter(f => f.kind === 'Column').length;
assert.strictEqual(bs.length, ncol, 'one bond-slip spring per base column');
const SyH = 2.54 * Math.pow(19 / 8437 * 420 / Math.sqrt(30) * 1.8, 2.5) + 0.34; near(bs[0].Sy, SyH, 1e-3, 'Sy (mm)'); near(bs[0].Su, 35 * SyH, 0.05, 'Su');
const zls = a.elements.filter(e => e.type === 'zeroLengthSection'); assert.strictEqual(zls.length, ncol);
assert(zls.every(e => Math.abs(e.orient[2]) > 0.999), 'local x along the column');
const bmat = a.uniax.find(u => u.type === 'Bond_SP01'); assert(bmat && bmat.args[0] === 420000 && Math.abs(bmat.args[1] - SyH / 1000) < 1e-6, 'Bond_SP01 args');
const t = OS.Tables.list.find(x => x.name === 'Bond-slip springs at column bases').build({ m: M }); assert.strictEqual(t.rows.length, ncol);
let py = true; try { cp.execSync('python3 -c "import openseespy.opensees"', { stdio: 'ignore' }); } catch (e) { py = false; }
if (!py) { console.log('bondslip: hand checks OK (OpenSeesPy not installed — run skipped)'); process.exit(0); }
OS.RUNNER_PY = fs.readFileSync(__dirname + '/../src/runner.py', 'utf8'); const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oss_bs_'));
const run = (Mx, tag) => { const f = path.join(dir, tag + '.py'); fs.writeFileSync(f, OS.RUNNER_PY.replace('__MODEL_JSON__', () => JSON.stringify(OS.buildAnalysis(OS.clone(Mx)))));
  cp.execSync(`python3 ${f} --cases=DEAD,SIDL,LIVE,GRAV-NL,PUSH-X --no-tests`, { cwd: dir, stdio: 'ignore', timeout: 300000 });
  const R = JSON.parse(fs.readFileSync(path.join(dir, tag + '_results.json'), 'utf8')); return R; };
const R1 = run(M, 'bs'), M0 = OS.clone(M); M0.frameSections.find(s => s.name === cs.name).bondSlip = 'tidak'; const R0 = run(M0, 'nobs');
const curve = (R) => { const r = R.cases['PUSH-X'], st = Object.values(r.mon.stories).pop(); return { u: st.ux, V: r.mon.V.map(v => Math.abs(v[0])), ok: r.ok !== false, log: R.log }; };
const c1 = curve(R1), c0 = curve(R0); assert(c1.V.length > 50, 'pushover ran with bond-slip: ' + c1.V.length + ' ' + c1.log.slice(-4).join(' | '));
const k = (c) => { const i = c.u.findIndex(x => Math.abs(x) > 0.002); return c.V[i] / Math.abs(c.u[i]); }, k1 = k(c1), k0 = k(c0);
assert(k1 < 0.97 * k0, `initial stiffness lower with bond-slip: ${k1.toFixed(0)} vs ${k0.toFixed(0)}`);
const V1 = Math.max(...c1.V), V0 = Math.max(...c0.V); assert(V1 > 0.8 * V0 && V1 < 1.1 * V0, `strength of the same order: ${V1.toFixed(1)} vs ${V0.toFixed(1)}`);
console.log(`bondslip: OK — Sy ${bs[0].Sy} mm, K at 2 mm ${k1.toFixed(0)} vs ${k0.toFixed(0)} kN/m, Vmax ${V1.toFixed(1)} vs ${V0.toFixed(1)} kN`);
