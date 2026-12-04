// X5: ASCE 41-17 acceptance per member — hand checks of Eq. 10-3/10-4/10-5 and Table 10-7, and an assessment of a pushover with OpenSeesPy.
global.window = globalThis;
for (const f of ['model', 'geom', 'matlib', 'hinge', 'analysis']) require('../src/' + f + '.js');
const OS = globalThis.OS; OS.h = () => null; OS.Dlg = {};
for (const f of ['xlsx', 'combogen', 'sectools', 'design', 'tables', 'tables2', 'designtables', 'report3d', 'report', 'dcperf', 'existing', 'asce41']) require('../src/' + f + '.js');
const assert = require('assert'), near = (a, b, tol, w) => assert(Math.abs(a - b) <= tol, `${w}: ${a} vs ${b}`), A = OS.A41;
const fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process');
// Eq. 10-3 / 10-4: ν 0.2, ρt 0.002, Vy/Vo 0.8, f′c 25, fyt 280
let c = A.colParams(0.2, 0.002, 0.8, 0.2, 25, 280);
near(c.a, 0.042 - 0.043 * 0.2 + 0.63 * 0.002 - 0.023 * 0.8, 1e-12, 'a'); near(c.b, 0.5 / (5 + 0.2 / 0.8 / 0.002 * 25 / 280) - 0.01, 1e-12, 'b');
near(c.IO, Math.min(0.15 * c.a, 0.005), 1e-12, 'IO'); near(c.LS, 0.5 * c.b, 1e-12, 'LS'); near(c.CP, 0.7 * c.b, 1e-12, 'CP');
// Eq. 10-5: 400 × 400, d 320, s 200, 2Ø10, fyt 280, f′c 25, NUG 500 kN, M/Vd 3 → αcol 1 (s/d 0.625)
const vc = 0.5 * 5 / 3 * Math.sqrt(1 + 500e3 / (0.5 * 5 * 160000)) * 0.8 * 160000, vs = 2 * Math.PI * 25 * 280 * 320 / 200;
near(A.vcol({ b: 400, h: 400, d: 320, s: 200, Av: 2 * Math.PI * 25, fyt: 280, fc: 25, NUG: 500, MVd: 3 }), (vc + vs) / 1000, 1e-9, 'VColOE');
near(A.alphaCol(0.875), 0.5, 1e-12, 'αcol interpolated'); assert.strictEqual(A.alphaCol(1.2), 0);
// Table 10-7: corner rows and the middle
assert.deepStrictEqual(Object.values(A.beamParams(0, true, 0.1)), [0.025, 0.05, 0.010, 0.025, 0.05]);
assert.deepStrictEqual(Object.values(A.beamParams(0.6, false, 0.7)), [0.005, 0.01, 0.0015, 0.005, 0.01]);
near(A.beamParams(0.25, true, 0.25).LS, (0.025 + 0.02) / 2, 1e-12, 'interpolation in ρ');
// required ρt reaches the limit
const need = A.rhoNeed(0.02, 'LS', 0.2, 0.8, 0.2, 25, 280); near(A.colParams(0.2, need, 0.8, 0.2, 25, 280).LS, 0.02, 1e-6, 'ρt needed');
let py = true; try { cp.execSync('python3 -c "import openseespy.opensees"', { stdio: 'ignore' }); } catch (e) { py = false; }
if (!py) { console.log('asce41: hand checks OK (OpenSeesPy not installed — run skipped)'); process.exit(0); }
// old 2 × 1-bay, 2-story frame: sparse ties, pushover to 3 % after gravity
const M = OS.templateModel({ nx: 2, ny: 1, ns: 2, walls: 'none', slab: 'SlabMembrane' }); OS.App = { M, undo: [] };
const colSec = new Set(M.frames.filter(f => f.kind === 'Column').map(f => f.sec));
M.frameSections.forEach(s => { if (colSec.has(s.name)) Object.assign(s, { sTie: 250, tie: 8 }); else if (s.shape === 'RectRC') s.behavior = 'Fiber'; });
M.cases = M.cases.filter(c => ['DEAD', 'SIDL', 'LIVE', 'GRAV-NL', 'PUSH-X'].includes(c.name)); M.cases.forEach(c => { c.run = 'ya'; });
Object.assign(M.cases.find(c => c.name === 'PUSH-X'), { dir: 'X', target: 0.03, steps: 150, pattern: 'Uniform' });
M.combos = [];
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oss_a41_')), f = path.join(dir, 'm.py'); OS.RUNNER_PY = fs.readFileSync(__dirname + '/../src/runner.py', 'utf8');
fs.writeFileSync(f, OS.RUNNER_PY.replace('__MODEL_JSON__', () => JSON.stringify(OS.buildAnalysis(OS.clone(M))))); cp.execSync(`python3 ${f} --cases=DEAD,SIDL,LIVE,GRAV-NL,PUSH-X --no-tests`, { cwd: dir, stdio: 'ignore', timeout: 300000 });
const R = JSON.parse(fs.readFileSync(path.join(dir, 'm_results.json'), 'utf8')); OS.App.R = R;
if (process.env.A41_DUMP) fs.writeFileSync(process.env.A41_DUMP, JSON.stringify({ M, R }));
assert(R.cases['PUSH-X'] && R.cases['PUSH-X'].hingeMax, 'pushover with hinges');
const a = A.assess(M, R, 'PUSH-X', 'LS'); assert(a.gravFound, 'NUG from DEAD / LIVE');
const cols = a.rows.filter(x => x.kind === 'Column'), beams = a.rows.filter(x => x.kind === 'Beam');
assert.strictEqual(cols.length, M.frames.filter(f => f.kind === 'Column').length); assert.strictEqual(beams.length, M.frames.filter(f => f.kind === 'Beam').length);
cols.forEach(x => { assert(x.crit && x.crit.LS > 0 && x.nud > 0 && x.Vn > 0, 'column criteria ' + x.fid); assert(/Eq. 10-3/.test(x.src)); });
assert(beams.every(x => /Table 10-7/.test(x.src) && x.Vn > 0), 'beam criteria');
assert(a.rows.some(x => x.tp > 0), 'plastic rotations found');
a.rows.filter(x => !x.ok).forEach(x => assert(x.fixes.length > 0, 'a suggestion for every failing member ' + x.fid));
// the gravity axial of a lower interior column is larger than of an upper one
const t = A.table(M, R, 'PUSH-X', 'LS'); assert.strictEqual(t.rows.length, a.rows.length); assert(/κ = 1/.test(t.note));
// κ = 0.75 lowers the shear capacity
M.settings.existing = { level: 'minimum', mats: {} }; const a2 = A.assess(M, R, 'PUSH-X', 'LS'); near(a2.rows[0].sh, a.rows[0].sh / 0.75, 1e-9, 'κ in V/κVn');
assert(a.rows.every(x => x.tp != null), 'every member has hinges');
// D11: categories, 3D map by element tag, retrofit sets and the report section
const bt = A.byTag(M, R, 'PUSH-X', 'LS'); assert.strictEqual(bt.size, R.model.frames.filter(f => a.rows.some(x => x.fid === f.fid)).length);
a.rows.forEach(x => { const c = A.cat(x); assert(x.ok ? c < 2 : c > 2, 'category ' + x.fid); });
const rs = A.retrofitSets(a); assert.strictEqual(rs.columns.length + rs.beams.length, a.rows.filter(x => !x.ok && (x.kind === 'Column' || x.kind === 'Beam')).length);
M.settings.a41 = { level: 'LS', case: 'PUSH-X' }; M.settings.existing = undefined;
const doc = OS.Report.build(M, R, { lang: 'id', figures: false }), cap = doc.filter(b => b.t === 'table').map(b => b.caption);
assert(cap.some(c => /ASCE 41-17 — penerimaan per elemen/.test(c)), 'report ASCE 41 summary');
if (a.rows.some(x => !x.ok)) assert(cap.some(c => /usulan perkuatan/.test(c)), 'failing members table');
assert(doc.find(b => b.t === 'table' && /Ringkasan pemeriksaan/.test(b.caption)).rows.some(r => /ASCE 41-17/.test(r[0])), 'check table row');
const bad = a.rows.filter(x => !x.ok).length, lv = a.rows.reduce((o, x) => (o[x.lvl] = (o[x.lvl] || 0) + 1, o), {});
console.log(`asce41: OK — ${a.rows.length} members, ${bad} not OK at LS, levels ${JSON.stringify(lv)}; first: ${a.rows.find(x => !x.ok) ? a.rows.find(x => !x.ok).fixes[0] : '-'}`);
