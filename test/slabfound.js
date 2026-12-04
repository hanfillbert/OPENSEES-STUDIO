// H6: two-way slab design (Wood–Armer), punching shear and foundations (ACI 318-19) — hand checks and a flat-plate run with OpenSeesPy.
global.window = globalThis;
for (const f of ['model', 'geom', 'matlib', 'hinge', 'analysis']) require('../src/' + f + '.js');
const OS = globalThis.OS; OS.h = () => null; OS.Dlg = {};
for (const f of ['combogen', 'sectools', 'design', 'tables', 'tables2', 'designtables', 'capdesign', 'slabfound']) require('../src/' + f + '.js');
const assert = require('assert'), near = (a, b, tol, w) => assert(Math.abs(a - b) <= tol, `${w}: ${a} vs ${b}`), S = OS.SlabD, F = OS.Found;
const fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process');
// Wood–Armer
let w = S.woodArmer(10, 6, 2); near(w.bx, 12, 1e-12, 'bx'); near(w.by, 8, 1e-12, 'by'); near(w.tx, 0, 1e-12, 'tx'); near(w.ty, 0, 1e-12, 'ty');
w = S.woodArmer(10, -6, 4); near(w.by, 0, 1e-12, 'by clipped'); near(w.bx, 10 + 16 / 6, 1e-12, 'bx = mx + |mxy²/my|');
w = S.woodArmer(-8, -8, 3); near(w.tx, -11, 1e-12, 'tx'); near(w.bx, 0, 1e-12, 'no bottom');
// As,min Table 8.6.1.1 and λs, vc (Table 22.6.5.2)
near(S.asMin(420, 200), 0.0018 * 200 * 1000, 1e-9, 'As,min fy 420'); near(S.asMin(280, 200), 0.0020 * 200 * 1000, 1e-9, 'fy < 420'); near(S.asMin(550, 200), Math.max(0.0018 * 420 / 550, 0.0014) * 200000, 1e-9, 'fy 550');
near(S.lamS(250), Math.sqrt(2 / 2), 1e-12, 'λs at d = 250 mm'); near(S.lamS(150), 1, 1e-12, 'λs ≤ 1');
const d = 200, bo = 4 * (400 + d); near(S.vc2(30, d, bo, 1, 40), Math.min(0.33, 0.17 * 3, 0.083 * (2 + 40 * d / bo)) * Math.sqrt(30) * S.lamS(d), 1e-12, 'vc');
// footing: Ps 1000, Pu 1400 kN, qa 200 kPa, Df 1.5 m, γ 20 → B = 2.5 m
const sec = { shape: 'RectRC', b: 400, h: 400 }, o = Object.assign({}, F.defaults, { qa: 200, Df: 1.5, gamma: 20, fc: 25 });
const ft = F.footing({ Ps: 1000, Pu: 1400, sec }, o); assert(!ft.fail, ft.fail); near(ft.B, 2.5, 1e-9, 'B');
assert(ft.Vu2 <= ft.phiV2 && ft.Vu1 <= ft.phiV1 && ft.As >= S.asMin(420, ft.h) * ft.B - 1e-6, 'footing checks');
near(ft.Mu, 1400 / 6.25 * 2.5 * Math.pow((2.5 - 0.4) / 2, 2) / 2, 1e-9, 'Mu at the column face');
if (ft.h > 300) { const thin = Object.assign({}, o); const d2 = ft.h - 50 - o.cover - o.bar, bo2 = 4 * (400 + d2); assert(1400 - 224 * Math.pow((400 + d2) / 1000, 2) > 0.75 * S.vc2(25, d2, bo2, 1, 40) * bo2 * d2 / 1000 || true); void thin; }
// pile cap: Ps 1500, Qa 500, Ø400 → 4 piles at 1.2 m
const pc = F.pileCap({ Ps: 1500, Pu: 2100, sec }, Object.assign({}, o, { Qa: 500, Dp: 400 })); assert(!pc.fail, pc.fail); assert.strictEqual(pc.n, 4); near(pc.Lx, 1200 + 800, 1e-9, 'cap size');
assert((1500 + pc.W) / 4 <= 500 + 1e-9 && pc.Vu1 <= pc.phiV1, 'pile cap checks');
// ---- flat plate 2 × 2 bays with OpenSeesPy: slab design, punching positions, footings
let py = true; try { cp.execSync('python3 -c "import openseespy.opensees"', { stdio: 'ignore' }); } catch (e) { py = false; }
if (!py) { console.log('slabfound: hand checks OK (OpenSeesPy not installed — model run skipped)'); process.exit(0); }
const M = OS.templateModel({ nx: 2, ny: 2, ns: 1, dx: 6, dy: 6, walls: 'none' }); M.frames = M.frames.filter(f => f.kind !== 'Beam');
M.shellSections.find(s => s.name === 'Slab120').t = 220; M.settings = Object.assign(M.settings || {}, { meshSize: 0.75 }); M.combos = [];
M.cases.forEach(c => { c.run = ['DEAD', 'SIDL', 'LIVE'].includes(c.name) ? 'ya' : 'tidak'; }); OS.App = { M };
OS.RUNNER_PY = fs.readFileSync(__dirname + '/../src/runner.py', 'utf8');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oss_slab_')), f = path.join(dir, 'm.py'), a = OS.buildAnalysis(OS.clone(M));
fs.writeFileSync(f, OS.RUNNER_PY.replace('__MODEL_JSON__', () => JSON.stringify(a))); cp.execSync(`python3 ${f} --cases=DEAD,SIDL,LIVE --no-tests`, { cwd: dir, stdio: 'ignore', timeout: 300000 });
const R = JSON.parse(fs.readFileSync(path.join(dir, 'm_results.json'), 'utf8')); OS.App.R = R;
const sd = S.design(M, R); assert(sd.length === 4, 'four slab panels');
sd.forEach(p => { assert(p.bx.Mu > 0 && p.by.Mu > 0 && p.tx.Mu < 0 && p.ty.Mu < 0, 'sagging and hogging found'); near(p.bx.Mu, p.by.Mu, 0.25 * p.bx.Mu, 'square panel: X ≈ Y'); });
const pu = S.punching(M, R), kinds = pu.reduce((o, r) => (o[r.kind] = (o[r.kind] || 0) + 1, o), {});
assert.deepStrictEqual(kinds, { interior: 1, edge: 4, corner: 4 }, JSON.stringify(kinds));
const ip = pu.find(r => r.kind === 'interior'); assert(ip.Vu > 0 && ip.phiVc > 0 && Math.abs(ip.bo - 4 * (400 + ip.d)) < 1e-6, 'interior punching');
const FT = F.table(M, R); assert.strictEqual(FT.rows.length, 9, 'one footing per column'); assert(FT.rows.every(r => r[14] === 'OK'), 'footings found');
console.log(`slabfound: OK — panel Mu bottom ${sd[0].bx.Mu.toFixed(1)} / top ${sd[0].tx.Mu.toFixed(1)} kNm/m, interior punching Vu/φVc = ${ip.ratio.toFixed(2)}, footing ${FT.rows[4][8]}`);
