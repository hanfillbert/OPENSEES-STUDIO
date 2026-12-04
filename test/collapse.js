// B6: progressive collapse — sudden column removal (GSA 2016 / UFC 4-023-03 alternate path, nonlinear dynamic) with OpenSeesPy.
global.window = globalThis;
for (const f of ['model', 'geom', 'matlib', 'hinge', 'analysis']) require('../src/' + f + '.js');
const OS = globalThis.OS; OS.h = () => null; OS.Dlg = {};
for (const f of ['tables', 'tables2']) require('../src/' + f + '.js');
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process');
let py = true; try { cp.execSync('python3 -c "import openseespy.opensees"', { stdio: 'ignore' }); } catch (e) { py = false; }
if (!py) { console.log('collapse: OpenSeesPy not installed — skipped'); process.exit(0); }
const M = OS.templateModel({ nx: 2, ny: 1, ns: 2, walls: 'none', slab: 'SlabMembrane' }); OS.App = { M, undo: [] };
M.frameSections.forEach(s => { if (s.shape === 'RectRC') s.behavior = 'Fiber'; });
const N = id => M.nodes.find(n => n.id === id), mid = M.frames.find(f => f.kind === 'Column' && Math.min(N(f.i).z, N(f.j).z) === 0 && N(f.i).x > 0 && N(f.i).x < 2 * Math.max(...M.nodes.map(n => n.x)) / 2 + 1e-6 && N(f.i).y === 0 && N(f.i).x === Math.max(...M.nodes.map(n => n.x)) / 2);
assert(mid, 'middle ground-story column');
const pt = {}; M.patterns.forEach(p => { pt[p.name] = p.type; });
const loads = M.patterns.filter(p => ['Dead', 'SuperDead', 'Live'].includes(p.type)).map(p => ({ pat: p.name, sf: (p.type === 'Live' ? 0.5 : 1.2) * 0.5 }));
M.cases = M.cases.filter(c => ['DEAD'].includes(c.name));
M.cases.push({ name: 'REMOVE', type: 'ColumnRemoval', loads, removeCols: mid.id, tr: 0.02, duration: 1.5, dt: 0.005, damping: 0.05, run: 'ya' });
// full GSA load 1.2D + 0.5L: the light perimeter beams cannot bridge the double span (12 m) — the run stops (collapse)
M.cases.push({ name: 'REMOVE-FULL', type: 'ColumnRemoval', loads: loads.map(l => ({ pat: l.pat, sf: 2 * l.sf })), removeCols: mid.id, tr: 0.02, duration: 0.5, dt: 0.005, damping: 0.05, run: 'ya' });
const a = OS.buildAnalysis(OS.clone(M)); OS.RUNNER_PY = fs.readFileSync(__dirname + '/../src/runner.py', 'utf8');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oss_pc_')), f = path.join(dir, 'm.py');
fs.writeFileSync(f, OS.RUNNER_PY.replace('__MODEL_JSON__', () => JSON.stringify(a))); cp.execSync(`python3 ${f} --cases=DEAD,REMOVE,REMOVE-FULL --no-tests`, { cwd: dir, stdio: 'ignore', timeout: 300000 });
const R = JSON.parse(fs.readFileSync(path.join(dir, 'm_results.json'), 'utf8')), r = R.cases.REMOVE, q = r.removal;
assert(r.ok !== false, 'removal analysis converged: ' + r.msg + ' ' + R.log.slice(-5).join(' | '));
assert(q && q.node && q.hist.t.length > 100, 'history recorded');
assert(q.uzMax < -0.001, 'the joint above drops: ' + q.uzMax);
assert(q.uzMax <= q.uzEnd + 1e-6, 'dynamic peak ≥ final (overshoot)'); assert(Math.abs(q.vEnd) < 0.05, 'comes to rest: ' + q.vEnd);
// the removed column is gone: its force is zero in the final state
const tags = R.model.frames.filter(x => x.fid === mid.id).map(x => x.tag); assert(tags.every(t => Math.abs((r.forces.max[t] || [0])[0]) < 1e-6), 'removed element has no force');
const t = OS.Tables.list.find(x => x.name === 'Progressive collapse: column removal').build({ R }); assert.strictEqual(t.rows.length, 2); assert(/^stable/.test(t.rows[0][8]), t.rows[0][8]); assert(R.cases['REMOVE-FULL'].ok === false && /stopped/.test(t.rows[1][8]), 'full load: collapse flagged');
// half load = stable alternate path
// UI field mapping: case type registered for the runner
assert(/'ColumnRemoval': case_removal/.test(OS.RUNNER_PY));
console.log(`collapse: OK — removed ${mid.id}: max ${(q.uzMax * 1000).toFixed(1)} mm, final ${(q.uzEnd * 1000).toFixed(1)} mm, ${t.rows[0][8]}`);
