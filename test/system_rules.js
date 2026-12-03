// Structural-system rules (I2): ACI 318-19 SMF / IMF / OMF in the checks and the auto-design, AISC 341-16 ductility levels per system.
global.window = globalThis;
for (const f of ['model', 'geom', 'matlib', 'hinge', 'analysis']) require('../src/' + f + '.js');
const OS = globalThis.OS; OS.h = () => null; OS.Dlg = {};
for (const f of ['combogen', 'sectools', 'design', 'db', 'autodesign']) require('../src/' + f + '.js');
const assert = require('assert'), DS = OS.Design, AD = OS.AutoDesign;
const near = (a, b, tol, w) => assert(Math.abs(a - b) <= tol, `${w}: ${a} vs ${b}`);
const B = { name: 'B', shape: 'RectRC', mat: 'fc30', rebarMat: 'BJTS420', b: 400, h: 650, cover: 40, nbB: 3, nbH: 2, dia: 22, tie: 10, sTie: 100, legsX: 2 };
const env = { Mpos: 100, Mneg: -200, Vu: 150, Tu: 0, Vg: 90 }, info = { L: 6000, hcI: 600, hcJ: 600 };
const d = 650 - 40 - 10 - 11, As = 3 * Math.PI * 22 * 22 / 4, Mn = DS.mn(As, 400, d, 30, 420), Mpr = DS.mn(As, 400, d, 30, 525);
// SMF: Ve = 2Mpr/ln + Vg, s ≤ min(d/4, 6db, 150)
let o = DS.beamCheck(B, 30, 420, env, Object.assign({ sys: 'SMF' }, info));
near(o.Ve, 2 * Mpr * 1e3 / 5400 + 90, 1e-6, 'SMF Ve'); near(o.sMaxH, Math.min(d / 4, 132, 150), 1e-9, 'SMF s');
// IMF §18.4.2.3(a): Ve = 2Mn/ln + Vg (fy), Vc counted; §18.4.2.4: s ≤ min(d/4, 8db, 24dt, 300)
o = DS.beamCheck(B, 30, 420, env, Object.assign({ sys: 'IMF' }, info));
near(o.Ve, Math.max(2 * Mn * 1e3 / 5400 + 90, 150), 1e-6, 'IMF Ve'); assert.strictEqual(o.VcE, o.Vc); near(o.sMaxH, Math.min(d / 4, 176, 240, 300), 1e-9, 'IMF s');
// OMF: analysis shear, s ≤ min(d/2, 600)
o = DS.beamCheck(B, 30, 420, env, Object.assign({ sys: 'OMF' }, info));
assert.strictEqual(o.Ve, 150); near(o.sMaxH, d / 2, 1e-9, 'OMF s');
// default (no sys) = SMF, unchanged
near(DS.beamCheck(B, 30, 420, env, info).Ve, 2 * Mpr * 1e3 / 5400 + 90, 1e-6, 'default SMF');

// column hoops: 600×600, 12D22, D10 — SMF from Ash, IMF so = min(8db, 24dt, c/2, 300) = 176 → 175, OMF min(16db, 48dt, c) = 352 → 350
const K = { name: 'K', shape: 'RectRC', mat: 'fc30', rebarMat: 'BJTS420', b: 600, h: 600, cover: 40, nbB: 4, nbH: 4, dia: 22, tie: 10 }, L = { db: 22, dt: 10, nb: 4, nh: 4 };
const opt = Object.assign({}, AD.defaults);
const hS = AD.columnHoops(K, L, 30, 420, 1000, Object.assign({}, opt, { rc: 'SMF' })), hI = AD.columnHoops(K, L, 30, 420, 1000, Object.assign({}, opt, { rc: 'IMF' })), hO = AD.columnHoops(K, L, 30, 420, 1000, Object.assign({}, opt, { rc: 'OMF' }));
assert(hS.ratio > 0 && hS.s <= 125, 'SMF Ash governs: ' + hS.s); assert.strictEqual(hI.s, 175); assert.strictEqual(hI.ratio, 0); assert.strictEqual(hO.s, 350);
assert.strictEqual(AD.rcLevel({ seismic: 'none' }), 'OMF'); assert.strictEqual(AD.rcLevel({ seismic: 'IMF' }), 'IMF'); assert.strictEqual(AD.rcLevel({}), 'SMF');

// auto-design of the beam: IMF needs fewer / wider-spaced hoops than SMF; OMF passes with stirrups at ≤ d/2
const bS = AD.beam(B, 30, 420, env, info, { rc: 'SMF' }), bI = AD.beam(B, 30, 420, env, info, { rc: 'IMF' }), bO = AD.beam(B, 30, 420, env, info, { rc: 'OMF' });
assert(!bS.fail && !bI.fail && !bO.fail, [bS.fail, bI.fail, bO.fail].join(' | '));
assert(bI.sp >= bS.sp && bO.sp >= bI.sp, `spacing SMF ${bS.sp} ≤ IMF ${bI.sp} ≤ OMF ${bO.sp}`); assert(bO.sp <= d / 2);
assert.strictEqual(bS.check.sys, 'SMF'); assert.strictEqual(bI.check.sys, 'IMF');

// steel ductility levels (AISC 341-16 Table D1.1) per system
const lv = (sys, kind) => (AD.steelDuct[sys] || {})[kind] || null;
assert.deepStrictEqual(['SMF', 'IMF', 'OMF', 'SCBF', 'OCBF', 'EBF'].map(s_ => [lv(s_, 'Beam'), lv(s_, 'Column'), lv(s_, 'Brace')]),
  [['hd', 'hd', 'hd'], ['md', 'md', 'md'], [null, null, null], ['hd', 'hd', 'hd'], [null, null, 'md'], [null, null, null]]);
// rules from the seismic data of the model
const M = OS.templateModel({ nx: 1, ny: 1, ns: 1 }); OS.App = { M };
assert.strictEqual(DS.rcSys(M), 'SMF');
OS.ComboGen.apply(M, { system: 'RC-IMF', R: 5, Omega0: 3, Cd: 4.5 }); assert.strictEqual(DS.rcSys(M), 'IMF');
OS.ComboGen.apply(M, { system: 'S-OCBF', R: 3.25, Omega0: 2, Cd: 3.25 }); assert.strictEqual(DS.steelSys(M), 'OCBF');
console.log('system rules OK');
