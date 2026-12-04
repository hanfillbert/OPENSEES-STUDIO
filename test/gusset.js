// F6: brace gusset plates (out-of-plane rotational springs, Hsiao et al. 2012) — hand Kθ/Mp, build checks, and a lower buckling load than rigid ends (OpenSeesPy).
global.window = globalThis;
for (const f of ['model', 'geom', 'matlib', 'hinge', 'analysis']) require('../src/' + f + '.js');
const OS = globalThis.OS; OS.h = () => null; OS.Dlg = {};
for (const f of ['tables', 'tables2']) require('../src/' + f + '.js');
const assert = require('assert'), near = (a, b, tol, w) => assert(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${w}: ${a} vs ${b}`);
const fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process');
const M = OS.templateModel({ nx: 1, ny: 1, ns: 1, walls: 'none', slab: 'SlabMembrane' }); OS.App = { M, undo: [] };
const sec = { name: 'HSS150', shape: 'Box', mat: 'BJ41', d: 150, b: 150, t: 6, behavior: 'Fiber', buckle: 'ya', nSub: 8, impRatio: 500, gusset: 'ya', gusTp: 12, gusLw: 200, gusW: 150, gusLavg: 150 };
M.frameSections.push(sec);
const st = M.materials.find(m => m.name === 'BJ41'), g = OS.gusset(sec, st), Ww = 150 + 2 * 200 * Math.tan(Math.PI / 6);
near(g.Ww, Ww, 1e-12, 'Whitmore'); near(g.K, 200000 * Ww * 12 ** 3 / 12 / 150 * 1e-6, 1e-12, 'Kθ'); near(g.Mp, Ww * 144 * st.fy / 4 * 1e-6, 1e-12, 'Mp');
// brace from the bottom of the right column line to the top-left joint: a +X push compresses it
const top = M.nodes.find(n => n.z > 0 && n.x === 0 && n.y === 0), bot = M.nodes.filter(n => n.z === 0 && n.y === 0 && n.x > 0).sort((a, b) => a.x - b.x)[0];
M.frames.push({ id: 'br1', i: bot.id, j: top.id, sec: 'HSS150', kind: 'Brace' });
const a = OS.buildAnalysis(OS.clone(M)); assert.strictEqual((a.gussets || []).length, 2, 'two gusset springs');
const zl = a.elements.find(e => e.tag === a.gussets[0].ele); assert(zl.orient && zl.orient.length === 6 && zl.mats.length === 6, 'oriented 6-DOF spring');
const t = OS.Tables.list.find(x => x.name === 'Brace gusset plates and fracture').build({ m: M }); assert.strictEqual(t.rows.length, 2);
let py = true; try { cp.execSync('python3 -c "import openseespy.opensees"', { stdio: 'ignore' }); } catch (e) { py = false; }
if (!py) { console.log('gusset: build checks OK (OpenSeesPy not installed — run skipped)'); process.exit(0); }
M.frameSections.find(s => s.name === 'K400x400').behavior = 'Elastic'; M.frameSections.find(s => s.name === 'B300x500').behavior = 'Elastic';
M.cases = M.cases.filter(c => ['DEAD', 'SIDL', 'LIVE', 'GRAV-NL', 'PUSH-X'].includes(c.name)); Object.assign(M.cases.find(c => c.name === 'PUSH-X'), { dir: 'X', target: 0.01, steps: 100, pattern: 'Uniform' });
OS.RUNNER_PY = fs.readFileSync(__dirname + '/../src/runner.py', 'utf8'); const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oss_gus_'));
const run = (Mx, tag) => { const f = path.join(dir, tag + '.py'), an = OS.buildAnalysis(OS.clone(Mx)); fs.writeFileSync(f, OS.RUNNER_PY.replace('__MODEL_JSON__', () => JSON.stringify(an)));
  cp.execSync(`python3 ${f} --cases=DEAD,SIDL,LIVE,GRAV-NL,PUSH-X --no-tests`, { cwd: dir, stdio: 'ignore', timeout: 300000 }); const R = JSON.parse(fs.readFileSync(path.join(dir, tag + '_results.json'), 'utf8')), r = R.cases['PUSH-X'];
  const e1 = an.frames.find(q => q.fid === 'br1' && q.seg === 0).tag, i = R.model.order.frames.indexOf(e1), n = R.nst; return Math.min(...r.snaps.map(sn => sn.frc[i * 6 * n])); };
const Cg = run(M, 'gus'), M0 = OS.clone(M); M0.frameSections.find(s => s.name === 'HSS150').gusset = 'tidak'; const C0 = run(M0, 'rigid');
assert(Cg < 0 && C0 < 0, 'brace in compression'); assert(-Cg < 0.95 * -C0, `gussets lower the buckling load: ${(-Cg).toFixed(1)} vs ${(-C0).toFixed(1)} kN`);
console.log(`gusset: OK — Kθ ${g.K.toFixed(1)} kNm/rad, Mp ${g.Mp.toFixed(2)} kNm; peak compression ${(-Cg).toFixed(1)} kN with gussets vs ${(-C0).toFixed(1)} kN rigid ends`);
