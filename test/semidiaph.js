// D3: semi-rigid floor diaphragm from Membrane slabs (membrane shells, plate bending 1 %) — build checks and a point load shared by the frames (OpenSeesPy).
global.window = globalThis;
for (const f of ['model', 'geom', 'matlib', 'hinge', 'analysis']) require('../src/' + f + '.js');
const OS = globalThis.OS, assert = require('assert');
const fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process');
const M = OS.templateModel({ nx: 2, ny: 2, ns: 1, walls: 'none', slab: 'SlabMembrane' });
M.frameSections.forEach(s => { s.behavior = 'Elastic'; });
const corner = M.nodes.find(n => n.z > 0 && n.x === 0 && n.y === 0);
M.patterns.push({ name: 'PX', type: 'Other', sw: 0 }); M.loads.nodal.push({ node: corner.id, pat: 'PX', F: [100, 0, 0, 0, 0, 0] });
M.cases = [{ name: 'PX', type: 'LinearStatic', loads: [{ pat: 'PX', sf: 1 }] }];
const st = M.stories[1].name, A0 = OS.buildAnalysis(OS.clone(M)); M.diaphragms[st] = 'semi'; const A1 = OS.buildAnalysis(OS.clone(M));
assert.strictEqual(A1.diaphragms.length, 0, 'no rigid diaphragm on the semi-rigid floor'); const de = A1.elements.filter(e => e.role === 'diaphragm');
assert(de.length >= 4, 'membrane shells made'); const sec = A1.sections.find(x => x.tag === de[0].sec); assert.strictEqual(sec.args[4], 0.01, 'plate bending scaled');
assert(Math.abs(A1.totalMass - A0.totalMass) < 1e-6 * A0.totalMass, `no extra mass: ${A1.totalMass} vs ${A0.totalMass}`);
let py = true; try { cp.execSync('python3 -c "import openseespy.opensees"', { stdio: 'ignore' }); } catch (x) { py = false; }
if (!py) { console.log('semidiaph: build checks OK (OpenSeesPy not installed — run skipped)'); process.exit(0); }
OS.RUNNER_PY = fs.readFileSync(__dirname + '/../src/runner.py', 'utf8'); const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oss_sd_'));
const run = (kind, tag) => { const Mx = OS.clone(M); Mx.diaphragms[st] = kind; const an = OS.buildAnalysis(Mx), f = path.join(dir, tag + '.py');
  fs.writeFileSync(f, OS.RUNNER_PY.replace('__MODEL_JSON__', () => JSON.stringify(an))); cp.execSync(`python3 ${f} --cases=PX --no-tests`, { cwd: dir, stdio: 'ignore', timeout: 300000 });
  const R = JSON.parse(fs.readFileSync(path.join(dir, tag + '_results.json'), 'utf8')), d = R.cases.PX.disp, t = an.nodes.find(n => Math.abs(n[1] - corner.x) < 1e-6 && Math.abs(n[2] - corner.y) < 1e-6 && Math.abs(n[3] - corner.z) < 1e-6)[0];
  return Math.abs((d.max || d)[t][0]); };
const dr = run(true, 'rigid'), ds = run('semi', 'semi'), dn = run(false, 'none');
assert(dr <= ds * 1.02 && ds < 0.7 * dn, `rigid ${dr} ≤ semi ${ds} < none ${dn}`);
console.log(`semidiaph: OK — ${de.length} membrane shells; corner ux rigid ${(dr * 1000).toFixed(3)} mm, semi ${(ds * 1000).toFixed(3)} mm, none ${(dn * 1000).toFixed(3)} mm`);
