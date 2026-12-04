// F4: composite steel beam + slab — AISC 360-16 §I3 hand checks (Mp, Mn+, Itr, Ilb, studs) and a stiffer / stronger frame in OpenSeesPy.
global.window = globalThis;
for (const f of ['model', 'geom', 'matlib', 'hinge', 'analysis']) require('../src/' + f + '.js');
const OS = globalThis.OS; OS.h = () => null; OS.Dlg = {};
for (const f of ['tables', 'tables2']) require('../src/' + f + '.js');
const assert = require('assert'), near = (a, b, tol, w) => assert(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${w}: ${a} vs ${b}`);
const fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process');
const M = OS.templateModel({ nx: 1, ny: 1, ns: 1, walls: 'none', slab: 'SlabMembrane' }); OS.App = { M, undo: [] };
const d = 400, bf = 200, tf = 13, tw = 8, Fy = 250, fc = 30, Ec = M.materials.find(m => m.name === 'fc30').E, be = 1500, tc = 120;
const sec = { name: 'CB400', shape: 'ISteel', mat: 'BJ41', d, bf, tf, tw, behavior: 'Elastic', compSlab: 'ya', slabMat: 'fc30', compTc: tc, compHr: 0, compBeff: be, compN: 0 };
M.frameSections.push(sec);
const As = 2 * bf * tf + tw * (d - 2 * tf), Zx = bf * tf * (d - tf) + tw * (d - 2 * tf) ** 2 / 4, Is = (bf * d ** 3 - (bf - tw) * (d - 2 * tf) ** 3) / 12;
let p = OS.CompBeam.props(M, sec);
near(p.Mp, Fy * Zx * 1e-6, 0.005, 'Mp = Fy·Zx');
// full composite, PNA in the slab (AsFy < 0.85f′c·beff·tc): Mn = AsFy(d/2 + tc − a/2)
assert(As * Fy < 0.85 * fc * be * tc); const a = As * Fy / (0.85 * fc * be);
near(p.MnPos, As * Fy * (d / 2 + tc - a / 2) * 1e-6, 0.005, 'Mn+ full composite');
// transformed section by hand (neutral axis in the slab → cracked concrete below it)
const n = 200000 / Ec, xc = (-As + Math.sqrt(As * As + 4 * (be / (2 * n)) * As * (d / 2 + tc))) / (2 * be / (2 * n)), y0 = d / 2 + tc - xc;
near(p.Itr, Is + As * y0 * y0 + be * xc ** 3 / (3 * n), 1e-3, 'Itr');
assert(p.Ilb < p.Itr && p.Ilb > Is, 'Is < Ilb < Itr');
// partial composite: 10 studs Ø19 → ΣQn = 10·min(0.5Asa√(f′cEc), Asa·Fu)
Object.assign(sec, { compN: 10, compStudD: 19, compStudFu: 450 }); p = OS.CompBeam.props(M, sec);
const Asa = Math.PI * 19 * 19 / 4, Qn = Math.min(0.5 * Asa * Math.sqrt(fc * Ec), Asa * 450); near(p.Qn, Qn, 1e-9, 'Qn'); near(p.C, 10 * Qn, 1e-9, 'C = ΣQn');
assert(p.MnPos > p.Mp && p.MnPos < As * Fy * (d / 2 + tc - a / 2) * 1e-6, 'Mp < Mn+ partial < Mn+ full');
// negative moment: rebar 1000 mm² of 420 MPa adds to Mp
Object.assign(sec, { compN: 0, compAsr: 1000, compRebarMat: 'BJTS420' }); p = OS.CompBeam.props(M, sec); assert(p.MnNeg > p.Mp && p.MnNeg < p.Mp + 1000 * 420 * (d + tc) * 1e-6, 'Mn− with rebar');
// auto beff = min(L/4, spacing)
Object.assign(sec, { compBeff: 0, compSpacing: 2000 }); M.frames.filter(f => f.kind === 'Beam').forEach(f => { f.sec = 'CB400'; }); const L = OS.hingeDefaults(M, sec).L * 1000;
near(OS.CompBeam.beff(M, sec), Math.min(L / 4, 2000), 0.001, 'auto beff'); Object.assign(sec, { compBeff: be, compSpacing: 0 });
// analysis: elastic Iz, fiber slab patch, table
let an = OS.buildAnalysis(OS.clone(M)); assert.strictEqual(an.compBeams.length, 1);
const t = OS.Tables.list.find(x => x.name === 'Composite beams (steel + slab)').build({ m: M }); assert.strictEqual(t.rows.length, 1);
sec.behavior = 'Fiber'; an = OS.buildAnalysis(OS.clone(M)); const fsec = an.sections.find(x => x.name === 'CB400');
assert(fsec.patches.length === 4 && Math.abs(fsec.patches[3].y1 - d / 2e3) < 1e-9 && fsec.fibers.length === 1, 'slab patch above the flange + rebar fiber');
let py = true; try { cp.execSync('python3 -c "import openseespy.opensees"', { stdio: 'ignore' }); } catch (e) { py = false; }
if (!py) { console.log('compbeam: hand checks OK (OpenSeesPy not installed — run skipped)'); process.exit(0); }
M.cases = M.cases.filter(c => ['DEAD', 'SIDL', 'LIVE', 'GRAV-NL', 'PUSH-X'].includes(c.name)); Object.assign(M.cases.find(c => c.name === 'PUSH-X'), { dir: 'X', target: 0.03, steps: 100, pattern: 'Uniform' });
OS.RUNNER_PY = fs.readFileSync(__dirname + '/../src/runner.py', 'utf8'); const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oss_cb_'));
const run = (Mx, tag) => { const f = path.join(dir, tag + '.py'); fs.writeFileSync(f, OS.RUNNER_PY.replace('__MODEL_JSON__', () => JSON.stringify(OS.buildAnalysis(OS.clone(Mx)))));
  cp.execSync(`python3 ${f} --cases=DEAD,SIDL,LIVE,GRAV-NL,PUSH-X --no-tests`, { cwd: dir, stdio: 'ignore', timeout: 300000 }); const r = JSON.parse(fs.readFileSync(path.join(dir, tag + '_results.json'), 'utf8')).cases['PUSH-X'];
  return Math.max(...r.mon.V.map(v => Math.abs(v[0]))); };
M.frameSections.find(s => s.name === 'K400x400').behavior = 'Elastic';   // keep the columns elastic so the beams govern
const V1 = run(M, 'comp'), M0 = OS.clone(M); M0.frameSections.find(s => s.name === 'CB400').compSlab = 'tidak'; const V0 = run(M0, 'steel');
assert(V1 > 1.1 * V0, `composite frame stronger: ${V1.toFixed(1)} vs ${V0.toFixed(1)}`);
console.log(`compbeam: OK — Mp ${p.Mp.toFixed(1)}, Mn+ full ${(As * Fy * (d / 2 + tc - a / 2) * 1e-6).toFixed(1)} kNm, Itr/Is ${(p.Itr / Is).toFixed(2)}, Ilb/Is ${(p.Ilb / Is).toFixed(2)}; Vmax composite ${V1.toFixed(1)} vs steel ${V0.toFixed(1)} kN`);
