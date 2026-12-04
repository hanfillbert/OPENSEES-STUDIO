// H4: design optimization loop — sizing rules (pure) and a real design–analysis iteration with OpenSeesPy (skipped when it is not installed).
global.window = globalThis;
for (const f of ['model', 'geom', 'matlib', 'hinge', 'analysis']) require('../src/' + f + '.js');
const OS = globalThis.OS; OS.h = () => null; OS.Dlg = {};
for (const f of ['combogen', 'sectools', 'design', 'tables', 'tables2', 'designtables', 'autodesign', 'quantity', 'optim']) require('../src/' + f + '.js');
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process'), O = OS.Optim;
// ACI 318-19 size limits used when reducing
assert(O.rcLimits('Column', 300, 300) && !O.rcLimits('Column', 250, 400) && !O.rcLimits('Column', 300, 800));
assert(O.rcLimits('Beam', 250, 500) && O.rcLimits('Beam', 200, 800) === false && O.rcLimits('Beam', 200, 600) && O.rcLimits('Beam', 100, 400) === false);
// sizing on a fake design run: a failed RC column group is enlarged by 50 mm, a drift-exceeding steel beam gets an Ix requirement
const M = OS.templateModel({ nx: 1, ny: 1, ns: 2, walls: 'none', slab: 'none' }); OS.App = { M };
const cols = M.frames.filter(f => f.kind === 'Column'), sec0 = cols[0].sec, s0 = M.frameSections.find(s => s.name === sec0);
const run = { items: cols.map(f => ({ fid: f.id, kind: 'Column', mat: 'RC', res: { fail: 'no layout' }, ratio: null })) };
const ch = O.size(M, run, { ok: true, lim: 0.02, worst: { d: 0.001 }, list: [] }, { drift: true });
assert.strictEqual(ch.length, 1); const s1 = M.frameSections.find(s => s.name === ch[0].to);
assert(s1.b === s0.b + 50 && s1.h === s0.h + 50 && s1.optGrown && cols.every(f => f.sec === s1.name), 'column enlarged');
// a grown section is never reduced
const ch2 = O.size(M, { items: cols.map(f => ({ fid: f.id, kind: 'Column', mat: 'RC', res: { sec: s1 }, ratio: 0.2 })) }, { ok: true, lim: 0.02, worst: { d: 0.001 }, list: [] }, { downsize: true, low: 0.5 });
assert.strictEqual(ch2.length, 0, 'grown section kept');
// ---- real loop with OpenSeesPy
let py = true; try { cp.execSync('python3 -c "import openseespy.opensees"', { stdio: 'ignore' }); } catch (e) { py = false; }
if (!py) { console.log('optim: sizing OK (OpenSeesPy not installed — loop skipped)'); process.exit(0); }
OS.RUNNER_PY = fs.readFileSync(__dirname + '/../src/runner.py', 'utf8');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oss_opt_'));
const m = OS.templateModel({ nx: 2, ny: 1, ns: 2, walls: 'none', slab: 'none' }); OS.App = { M: m };
const analyze = async (mm, it) => { const a = OS.buildAnalysis(OS.clone(mm)), f = path.join(dir, `it${it}.py`); fs.writeFileSync(f, OS.RUNNER_PY.replace('__MODEL_JSON__', () => JSON.stringify(a)));
  cp.execSync(`python3 ${f} --cases=${O.linearCases(mm).join(',')} --no-tests`, { cwd: dir, stdio: 'ignore', timeout: 300000 }); return JSON.parse(fs.readFileSync(f.replace(/\.py$/, '_results.json'), 'utf8')); };
(async () => {
  const out = await O.run(m, analyze, { maxIter: 4, ad: { group: 'section' }, price: { conc: 1000, rebar: 10 } });
  out.hist.forEach(r => console.log(`  it ${r.it}: changed ${r.changed}, fail ${r.fail}, maxD/C ${r.maxR.toFixed(2)}, drift ${r.drift.toFixed(4)}/${r.lim}, resized ${r.resized.length}, rebar ${(r.rebar / 1000).toFixed(2)} t, cost ${Math.round(r.cost)}`));
  assert(out.hist.length >= 1 && out.hist[0].members > 0, 'members designed');
  assert(out.hist.every(r => r.cost > 0), 'cost recorded');
  if (out.hist.length > 1) assert(out.hist[out.hist.length - 1].changed <= out.hist[0].changed, 'changes decrease');
  assert(m.frames.every(f => m.frameSections.some(s => s.name === f.sec)), 'all members have a section');
  console.log(`optim: OK (${out.hist.length} iteration(s), ${out.converged ? 'converged' : 'not converged'})`);
})().catch(e => { console.error(e); process.exit(1); });
