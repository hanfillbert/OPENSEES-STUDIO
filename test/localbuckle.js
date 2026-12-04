// F5: local buckling of steel plates in fiber sections — σcr by hand, Hysteretic envelope, and a weaker / degrading steel frame (OpenSeesPy).
global.window = globalThis;
for (const f of ['model', 'geom', 'matlib', 'hinge', 'analysis']) require('../src/' + f + '.js');
const OS = globalThis.OS; OS.h = () => null; OS.Dlg = {};
for (const f of ['tables', 'tables2']) require('../src/' + f + '.js');
const assert = require('assert'), near = (a, b, tol, w) => assert(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${w}: ${a} vs ${b}`);
const fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process');
const M = OS.templateModel({ nx: 1, ny: 1, ns: 1, walls: 'none', slab: 'SlabMembrane' }); OS.App = { M, undo: [] };
const st = M.materials.find(m => m.name === 'BJ41'), E = st.E, nu = st.nu ?? 0.3;
const sec = { name: 'WFslender', shape: 'ISteel', mat: 'BJ41', d: 400, bf: 300, tf: 8, tw: 6, behavior: 'Fiber', localBuckle: 'ya' }; M.frameSections.push(sec);
const scr = (k, b, t) => k * Math.PI ** 2 * E / (12 * (1 - nu * nu)) * (t / b) ** 2;
const ev = OS.LocalBuckle.plates(sec).map(pl => OS.LocalBuckle.env(st, pl, sec));
near(ev[0].scr, scr(0.43, 150, 8), 1e-12, 'flange σcr'); near(ev[1].scr, scr(4, 384, 6), 1e-12, 'web σcr');
assert(ev[0].peak < st.fy && Math.abs(ev[0].peak - ev[0].scr) < 1e-9, 'slender flange peaks at σcr < Fy');
const cmp = OS.LocalBuckle.env(st, { part: 'flange', b: 100, t: 15, k: 0.43 }, {}); assert(cmp.peak === st.fy && cmp.elb > 3 * cmp.ey, 'compact flange: Fy, onset well past εy');
assert.deepStrictEqual(ev[0].args.slice(6, 12).map(x => Math.sign(x)), [-1, -1, -1, -1, -1, -1]); near(ev[0].args[10], -0.2 * ev[0].peak, 1e-12, 'residual 0.2·peak');
M.frames.filter(f => f.kind === 'Column').forEach(f => { f.sec = 'WFslender'; });
const an = OS.buildAnalysis(OS.clone(M)), fsec = an.sections.find(x => x.name === 'WFslender'), mats = new Set(fsec.patches.map(p => p.mat));
assert.strictEqual(mats.size, 2, 'flange and web materials'); mats.forEach(t => assert.strictEqual(an.uniax.find(u => u.tag === t).type, 'Hysteretic'));
const t = OS.Tables.list.find(x => x.name === 'Local buckling of steel plates').build({ m: M }); assert.strictEqual(t.rows.length, 2);
let py = true; try { cp.execSync('python3 -c "import openseespy.opensees"', { stdio: 'ignore' }); } catch (e) { py = false; }
if (!py) { console.log('localbuckle: hand checks OK (OpenSeesPy not installed — run skipped)'); process.exit(0); }
M.frameSections.find(s => s.name === 'B300x500').behavior = 'Elastic';
M.cases = M.cases.filter(c => ['DEAD', 'SIDL', 'LIVE', 'GRAV-NL', 'PUSH-X'].includes(c.name)); Object.assign(M.cases.find(c => c.name === 'PUSH-X'), { dir: 'X', target: 0.05, steps: 150, pattern: 'Uniform' });
OS.RUNNER_PY = fs.readFileSync(__dirname + '/../src/runner.py', 'utf8'); const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oss_lb_'));
const run = (Mx, tag) => { const f = path.join(dir, tag + '.py'); fs.writeFileSync(f, OS.RUNNER_PY.replace('__MODEL_JSON__', () => JSON.stringify(OS.buildAnalysis(OS.clone(Mx)))));
  cp.execSync(`python3 ${f} --cases=DEAD,SIDL,LIVE,GRAV-NL,PUSH-X --no-tests`, { cwd: dir, stdio: 'ignore', timeout: 300000 }); const r = JSON.parse(fs.readFileSync(path.join(dir, tag + '_results.json'), 'utf8')).cases['PUSH-X'];
  const V = r.mon.V.map(v => Math.abs(v[0])); return { max: Math.max(...V), end: V[V.length - 1] }; };
const a1 = run(M, 'lb'), M0 = OS.clone(M); M0.frameSections.find(s => s.name === 'WFslender').localBuckle = 'tidak'; const a0 = run(M0, 'nolb');
assert(a1.max < 0.97 * a0.max, `local buckling lowers the strength: ${a1.max.toFixed(1)} vs ${a0.max.toFixed(1)}`);
assert(a1.end < 0.9 * a1.max, `strength degrades after the peak: end ${a1.end.toFixed(1)} vs peak ${a1.max.toFixed(1)}`);
console.log(`localbuckle: OK — flange σcr ${ev[0].scr.toFixed(0)} MPa (b/t ${ev[0].slender}), Vmax ${a1.max.toFixed(1)} vs ${a0.max.toFixed(1)} kN without, end ${a1.end.toFixed(1)} kN`);
