// X3: old-building details — ACI 318-19 development length, ASCE 41-17 §10.3.5 splice stress, plain bars, effect on fiber sections and automatic hinges.
global.window = globalThis;
for (const f of ['model', 'geom', 'matlib', 'hinge', 'analysis']) require('../src/' + f + '.js');
const OS = globalThis.OS; OS.h = () => null; OS.Dlg = {};
for (const f of ['combogen', 'sectools', 'design', 'tables', 'tables2']) require('../src/' + f + '.js');
const assert = require('assert'), near = (a, b, tol, w) => assert(Math.abs(a - b) <= tol, `${w}: ${a} vs ${b}`);
const fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process');
const M = OS.templateModel({ nx: 1, ny: 1, ns: 1, walls: 'none' }); OS.App = { M, undo: [] };
const cs = M.frameSections.find(s => M.frames.some(f => f.kind === 'Column' && f.sec === s.name));   // 400 × 400, 12D19, Ø10, fy 420, f′c 30
Object.assign(cs, { sTie: 150, legsX: 2 });
// hand: cb = min(40 + 10 + 9.5, 281/3/2) = 46.83; Ktr = 40·2·78.54/(150·4) = 10.47; (cb+Ktr)/db = 3.02 → 2.5; ψs = 0.8
const cb = Math.min(59.5, 281 / 3 / 2), Ktr = 40 * 2 * Math.PI * 25 / (150 * 4), ldH = 420 / (1.1 * Math.sqrt(30)) * 0.8 / 2.5 * 19;
const d = OS.OldRC.ld(M, cs); near(d.cb, cb, 1e-6, 'cb'); near(d.Ktr, Ktr, 1e-6, 'Ktr'); near(d.conf, 2.5, 1e-12, 'conf cap'); near(d.ld, ldH, 1e-6, 'ld');
assert.strictEqual(OS.OldRC.splice(M, cs), null, 'no splice length → null');
cs.lapLen = 600; let sp = OS.OldRC.splice(M, cs); near(sp.fs, 1.25 * 420, 1e-9, 'long splice: 1.25fy cap'); assert.strictEqual(sp.factor, 1);
cs.lapLen = 300; cs.barType = 'plain'; sp = OS.OldRC.splice(M, cs);
near(sp.ld, 2 * ldH, 1e-6, 'plain bars 2ld'); near(sp.fs, 1.25 * 420 * Math.pow(300 / (2 * ldH), 2 / 3), 1e-9, 'fs = 1.25fy(lb/ld)^(2/3)'); assert(sp.factor < 0.7 && sp.factor > 0.55, 'factor ' + sp.factor);
// fiber: the column rebar material uses fs
const a = OS.buildAnalysis(OS.clone(M)); assert(a.warnings.some(w => /short lap splice/.test(w)), 'warning');
const st = a.uniax.filter(u => u.type === 'Steel02').map(u => u.args[0]); assert(st.some(v => Math.abs(v - 420 * sp.factor * 1000) < 10) && st.some(v => Math.abs(v - 420000) < 1), 'two rebar strengths: ' + st);
// automatic hinge: My lower with the splice
const Mh = OS.clone(M), ch = Mh.frameSections.find(s => s.name === cs.name); Object.assign(ch, { behavior: 'Hinge', hingeSrc: 'Automatic IMK from this section' });
const wS = OS.syncAutoHinges(Mh), myS = OS.matByName(Mh, 'IMK_' + cs.name).Fy_pos; ch.lapLen = 0; OS.syncAutoHinges(Mh); const my0 = OS.matByName(Mh, 'IMK_' + cs.name).Fy_pos;
assert(wS.some(w => /short lap splice/.test(w)), 'hinge note'); assert(myS < 0.9 * my0, `My with splice ${myS} < ${my0}`);
// table
const t = OS.Tables.list.find(x => x.name === 'Lap splices and bar development (old buildings)').build({ m: M }); assert.strictEqual(t.rows.length, 1); assert(/fiber/.test(t.rows[0][13]), t.rows[0][13]);
let py = true; try { cp.execSync('python3 -c "import openseespy.opensees"', { stdio: 'ignore' }); } catch (e) { py = false; }
if (!py) { console.log('oldrc: hand checks OK (OpenSeesPy not installed — run skipped)'); process.exit(0); }
// pushover: base shear lower with the short splice of plain bars
OS.RUNNER_PY = fs.readFileSync(__dirname + '/../src/runner.py', 'utf8'); const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oss_old_'));
const push = (Mx, tag) => { Mx.cases = Mx.cases.filter(c => c.type !== 'TimeHistory' && !/PUSH/.test(c.name)); Mx.cases.push({ name: 'PUSH-X', type: 'Pushover', prev: null, dir: 'X', target: 0.02, steps: 100, pattern: 'Uniform' });
  const f = path.join(dir, tag + '.py'); fs.writeFileSync(f, OS.RUNNER_PY.replace('__MODEL_JSON__', () => JSON.stringify(OS.buildAnalysis(OS.clone(Mx)))));
  cp.execSync(`python3 ${f} --cases=PUSH-X --no-tests`, { cwd: dir, stdio: 'ignore', timeout: 300000 });
  const r = JSON.parse(fs.readFileSync(path.join(dir, tag + '_results.json'), 'utf8')).cases['PUSH-X']; return Math.max(...r.mon.V.map(v => Math.abs(v[0]))); };
const M0 = OS.clone(M); M0.frameSections.find(s => s.name === cs.name).lapLen = 0;
const V1 = push(OS.clone(M), 'lap'), V0 = push(M0, 'cont'); assert(V1 < 0.95 * V0, `Vmax with splice ${V1} < ${V0}`);
console.log(`oldrc: OK — ld ${d.ld.toFixed(0)} mm (plain ${sp.ld.toFixed(0)}), fs ${sp.fs.toFixed(0)} MPa, Vmax ${V1.toFixed(1)} vs ${V0.toFixed(1)} kN continuous`);
