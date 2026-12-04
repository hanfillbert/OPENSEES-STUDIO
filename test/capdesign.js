// H3: capacity design per joint — steel SCWB (AISC 341-16 E3.4a) and panel zone (E3.6e, AISC 360-16 J10.6) by hand, RC SCWB / joint shear on a frame.
global.window = globalThis;
for (const f of ['model', 'geom', 'matlib', 'hinge', 'analysis']) require('../src/' + f + '.js');
const OS = globalThis.OS; OS.h = () => null; OS.Dlg = {};
for (const f of ['combogen', 'sectools', 'design', 'tables', 'tables2', 'designtables', 'aisc_shapes', 'diag', 'capdesign']) require('../src/' + f + '.js');
const assert = require('assert'), near = (a, b, tol, w) => assert(Math.abs(a - b) <= tol, `${w}: ${a} vs ${b}`), DS = OS.Design, C = OS.Cap;
// ---- steel interior joint by hand: H350x350x12x19 column (above and below), two WF600x200x11x17 beams, Fy = 250 MPa, Ry = 1.5
const gc = DS.steelGeo({ shape: 'ISteel', d: 350, bf: 350, tw: 12, tf: 19 }), gb = DS.steelGeo({ shape: 'ISteel', d: 400, bf: 200, tw: 8, tf: 13 });
const Mpr = 1.1 * 1.5 * 250 * gb.Zx / 1e6, Vu = 2 * Mpr * 1e3 / 7650 + 50, beam = { g: gb, Mpr, Vu, Sh: 0 };
const Puc = 1500, col = { g: gc, Fy: 250, Puc };
const r = C.steelJoint({ col, colA: col, strong: true, beams: [beam, beam], lcA: 3.5, lcB: 3.5 });
const sMpc = 2 * gc.Zx * (250 - Puc * 1e3 / gc.A) / 1e6, sMpb = 2 * (Mpr + Vu * (350 / 2) / 1e3);
near(r.scwb.sMpc, sMpc, 1e-6, 'ΣM*pc'); near(r.scwb.sMpb, sMpb, 1e-6, 'ΣM*pb'); near(r.scwb.ratio, sMpc / sMpb, 1e-9, 'ratio');
assert.strictEqual(r.scwb.ok, sMpc / sMpb > 1, 'SCWB verdict');
// panel zone: Ru = ΣMf/(db − tfb) − Vc, φRn = 0.6·Fy·dc·tw·(1 + 3bcf·tcf²/(db·dc·tw)) (Pr = 1500 kN < 0.75Py)
const Ru = 2 * Mpr * 1e3 / (400 - 13) - sMpb / 3.5, Py = 250 * gc.A / 1e3; assert(Puc < 0.75 * Py);
const phiRn = 0.6 * 250 * 350 * 12 * (1 + 3 * 350 * 19 * 19 / (400 * 350 * 12)) / 1e3;
near(r.pz.Ru, Ru, 1e-6, 'Ru'); near(r.pz.phiRn, phiRn, 1e-6, 'φRn'); assert(r.pz.ratio > 1, 'this panel zone needs a doubler');
const tReq = (Ru * 1e3 - 1.8 * 250 * 350 * 19 * 19 / 400) / (0.6 * 250 * 350); near(r.pz.tReq, tReq, 1e-6, 't required');
assert(r.pz.tp >= tReq - 12 && [6, 8, 10, 12, 16, 20, 25, 32, 40].includes(r.pz.tp), 'doubler from the plate list');
near(r.pz.tMin, ((400 - 26) + (350 - 38)) / 90, 1e-9, '(dz + wz)/90');
// with the doubler the strength is enough (same formula with tw + tp)
assert(0.6 * 250 * 350 * (12 + r.pz.tp) * (1 + 3 * 350 * 19 * 19 / (400 * 350 * (12 + r.pz.tp))) / 1e3 >= Ru, 'doubler sufficient');
// high axial load: J10-12 factor
const r2 = C.steelJoint({ col: Object.assign({}, col, { Puc: 0.9 * Py }), colA: col, strong: true, beams: [beam], lcA: 3.5, lcB: 3.5 }); near(r2.pz.f, 1.9 - 1.2 * 0.9, 1e-9, 'J10-12 factor');
// lighter column proposal has Zx ≥ Zreq
const sug = C.lighterColumn(3e6); assert(sug && DS.steelGeo({ shape: 'ISteel', d: sug.d, bf: sug.bf, tw: sug.tw, tf: sug.tf }).Zx >= 3e6);
// ---- RC frame (no results: P = 0)
const M = OS.templateModel({ nx: 2, ny: 1, ns: 2, walls: 'none', slab: 'none' }); OS.App = { M };
const rows = C.check(M, null); assert(rows.length > 0 && rows.every(q => q.kind === 'RC'));
const int = rows.find(q => q.colA && q.beams.length === 2 && q.dir === 'X'); assert(int && int.scwb.checked && int.joint, 'interior joint');
assert(Math.abs(int.scwb.ratio - int.scwb.sMnc / int.scwb.sMnb) < 1e-9);
// weaken the columns → SCWB fails with a proposal
const M2 = OS.clone(M), cs = M2.frameSections.find(s => s.name === M2.frames.find(f => f.kind === 'Column').sec); cs.b = 250; cs.h = 250; cs.nbB = 2; cs.nbH = 2; OS.App.M = M2;
const bad = C.check(M2, null).filter(q => !q.ok); assert(bad.length && bad.some(q => /Strong column/.test(q.fixes.join(' '))), 'SCWB failure proposed');
assert(bad.some(q => /Joint shear/.test(q.fixes.join(' '))), 'joint shear failure proposed');
// ---- steel frame
const M3 = OS.clone(M); M3.materials.push({ name: 'BJ41', type: 'Steel', fy: 250, fu: 410, E: 200000, nu: 0.3, gamma: 77 });
M3.frameSections.push({ name: 'H350', shape: 'ISteel', mat: 'BJ41', d: 350, bf: 350, tw: 12, tf: 19 }, { name: 'WF600', shape: 'ISteel', mat: 'BJ41', d: 600, bf: 200, tw: 11, tf: 17 });
M3.frames.forEach(f => { f.sec = f.kind === 'Column' ? 'H350' : 'WF600'; }); OS.App.M = M3;
const sr = C.check(M3, null); assert(sr.length && sr.every(q => q.kind === 'Steel'));
const sx = sr.find(q => q.colA && q.pz); assert(sx, 'steel joint with a panel zone');
const T = C.table(M3, null); assert.strictEqual(T.rows.length, sr.length);
console.log(`capdesign: OK (${rows.length} RC, ${sr.length} steel joint directions; doubler ${r.pz.tp} mm, suggestion ${sug.name})`);
