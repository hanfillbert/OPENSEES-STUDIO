// F7: EBF shear link — AISC 341-16 Vp / Mp / rotation limit by hand, oriented shear spring, and a yielding link in a pushover (OpenSeesPy).
global.window = globalThis;
for (const f of ['model', 'geom', 'matlib', 'hinge', 'analysis']) require('../src/' + f + '.js');
const OS = globalThis.OS; OS.h = () => null; OS.Dlg = {};
for (const f of ['tables', 'tables2']) require('../src/' + f + '.js');
const assert = require('assert'), near = (a, b, tol, w) => assert(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${w}: ${a} vs ${b}`);
const fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process');
const M = OS.templateModel({ nx: 1, ny: 1, ns: 1, walls: 'none', slab: 'SlabMembrane' }); OS.App = { M, undo: [] };
const st = M.materials.find(m => m.name === 'BJ41');
M.frameSections.push({ name: 'LINK', shape: 'ISteel', mat: 'BJ41', d: 400, bf: 200, tf: 13, tw: 8, behavior: 'Elastic', ebfLink: 'ya' });
M.frameSections.push({ name: 'BR150', shape: 'Box', mat: 'BJ41', d: 150, b: 150, t: 10, behavior: 'Truss' });
// split the y = 0 top beam (6 m) into beam – 0.8 m link – beam, braces from the bottom corners to the link ends
const nd = (x, z) => M.nodes.find(n => n.x === x && n.y === 0 && n.z === z).id, n1 = nd(0, 0), n2 = nd(0, 4), n7 = nd(6, 0), n8 = nd(6, 4);
const bm = M.frames.find(f => f.kind === 'Beam' && f.i === n2 && f.j === n8), e = 0.8;
M.nodes.push({ id: 'La', x: 3 - e / 2, y: 0, z: 4, restraint: [0, 0, 0, 0, 0, 0] }, { id: 'Lb', x: 3 + e / 2, y: 0, z: 4, restraint: [0, 0, 0, 0, 0, 0] });
M.frames = M.frames.filter(f => f !== bm);
M.frames.push(Object.assign({}, bm, { id: 'b1', j: 'La', sec: 'WF400x200' }), Object.assign({}, bm, { id: 'lnk', i: 'La', j: 'Lb', sec: 'LINK' }), Object.assign({}, bm, { id: 'b2', i: 'Lb', sec: 'WF400x200' }));
M.frames.push({ id: 'd1', i: n1, j: 'La', sec: 'BR150', kind: 'Brace' }, { id: 'd2', i: n7, j: 'Lb', sec: 'BR150', kind: 'Brace' });
const sec = M.frameSections.find(s => s.name === 'LINK'), k = OS.EbfLink(sec, st, e);
const Alw = (400 - 26) * 8, Z = 200 * 13 * 387 + 8 * 374 ** 2 / 4, Vp = 0.6 * st.fy * Alw / 1000, Mp = st.fy * Z * 1e-6;
near(k.Vp, Vp, 1e-12, 'Vp'); near(k.Mp, Mp, 1e-12, 'Mp'); near(k.rho, e * Vp / Mp, 1e-12, 'ρ'); assert.strictEqual(k.gCap, 0.08); assert.strictEqual(k.type, 'shear');
near(OS.EbfLink(sec, st, 2.0 * Mp / Vp).gCap, 0.08 - 0.4 * 0.06, 1e-9, 'intermediate link limit'); assert.strictEqual(OS.EbfLink(sec, st, 3 * Mp / Vp).gCap, 0.02);
const a = OS.buildAnalysis(OS.clone(M)); assert.strictEqual((a.ebfLinks || []).length, 1, 'one link spring'); const zl = a.elements.find(x => x.tag === a.ebfLinks[0].ele);
assert(zl.orient && Math.abs(zl.orient[5] - 1) < 1e-9, 'local y of the link = global Z');
let py = true; try { cp.execSync('python3 -c "import openseespy.opensees"', { stdio: 'ignore' }); } catch (x) { py = false; }
if (!py) { console.log('ebflink: hand checks OK (OpenSeesPy not installed — run skipped)'); process.exit(0); }
M.frameSections.find(s => s.name === 'K400x400').behavior = 'Elastic'; M.frameSections.find(s => s.name === 'B300x500').behavior = 'Elastic';
M.cases = M.cases.filter(c => ['DEAD', 'SIDL', 'LIVE', 'GRAV-NL', 'PUSH-X'].includes(c.name)); Object.assign(M.cases.find(c => c.name === 'PUSH-X'), { dir: 'X', target: 0.02, steps: 100, pattern: 'Uniform' });
OS.RUNNER_PY = fs.readFileSync(__dirname + '/../src/runner.py', 'utf8'); const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oss_ebf_'));
const run = (Mx, tag) => { const f = path.join(dir, tag + '.py'); fs.writeFileSync(f, OS.RUNNER_PY.replace('__MODEL_JSON__', () => JSON.stringify(OS.buildAnalysis(OS.clone(Mx)))));
  cp.execSync(`python3 ${f} --cases=DEAD,SIDL,LIVE,GRAV-NL,PUSH-X --no-tests`, { cwd: dir, stdio: 'ignore', timeout: 300000 }); return JSON.parse(fs.readFileSync(path.join(dir, tag + '_results.json'), 'utf8')); };
const R = run(M, 'ebf'), r = R.cases['PUSH-X'], g = r.linkRot[0], gy = k.Ry * Vp / (k.Ks * e);
assert(g > 3 * gy, `the link yields in shear: γ ${g} vs γy ${gy}`);
const M0 = OS.clone(M); M0.frameSections.find(s => s.name === 'LINK').ebfLink = 'tidak'; const r0 = run(M0, 'rigid').cases['PUSH-X'];
const Vend = (q) => Math.abs(q.mon.V[q.mon.V.length - 1][0]); assert(Vend(r) < 0.9 * Vend(r0), `link yielding limits the base shear: ${Vend(r).toFixed(1)} vs ${Vend(r0).toFixed(1)}`);
OS.App.R = R; const t = OS.Tables.list.find(x => x.name === 'EBF shear links: link rotation').build({ R, r }); assert.strictEqual(t.rows.length, 1); near(t.rows[0][9], g, 1e-3, 'table γ');
console.log(`ebflink: OK — Vp ${Vp.toFixed(1)} kN, Mp ${Mp.toFixed(1)} kNm, ρ ${k.rho.toFixed(2)} (shear link, limit 0.08); γ ${g.toFixed(4)} rad; V ${Vend(r).toFixed(1)} vs ${Vend(r0).toFixed(1)} kN without the spring`);
