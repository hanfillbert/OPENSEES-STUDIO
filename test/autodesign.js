// Automatic design (phase G): RC beam (ACI 318-19), RC column hoops (§18.7.5), AISC 341-16 width-thickness limits and the
// lightest-profile search, checked against hand calculations; plus a whole-model run on a synthetic result set.
global.window = globalThis;
for (const f of ['model', 'geom', 'matlib', 'hinge', 'analysis']) require('../src/' + f + '.js');
const OS = globalThis.OS; OS.h = OS.h || (() => null); OS.Dlg = OS.Dlg || {};
require('../src/sectools.js'); require('../src/design.js'); require('../src/db.js'); require('../src/autodesign.js');
const assert = require('assert'), AD = OS.AutoDesign, DS = OS.Design;
const M = OS.templateModel({ nx: 1, ny: 1, ns: 1 }); OS.App = { M };
const near = (a, b, tol, what) => assert(Math.abs(a - b) <= tol, `${what}: ${a} vs ${b}`);

// ---- beam 400×650, f'c 30, fy 420, Mu− = 205.25, Mu+ = 79.64 kNm (hand: d = 587.5, As,min = 783.3, As req top = 956.4 → 2D25 = 981.7)
const B = { name: 'B', shape: 'RectRC', mat: 'fc30', rebarMat: 'BJTS420', b: 400, h: 650, cover: 40, nbB: 2, nbH: 2, dia: 19, tie: 10 };
const env = { Mpos: 79.644, Mneg: -205.25, Vu: 126.77, Tu: 0.70337, Vg: 94.7 }, info = { L: 6000, hcI: 600, hcJ: 600 };
const k = 420 / (2 * 0.85 * 30 * 400), d = 650 - 40 - 10 - 12.5, Mn = 205.25e6 / 0.9, AsReq = (d - Math.sqrt(d * d - 4 * k * Mn / 420)) / (2 * k);
near(AsReq, 956.4, 0.2, 'As req'); near(DS.asReq(-205.25, 400, d, 30, 420), AsReq, 1e-6, 'DS.asReq');
const rb = AD.beam(B, 30, 420, env, info, { ties: [10] });
assert(!rb.fail, rb.fail); assert.strictEqual(rb.label, 'T2D25 B2D25 D10-125');
near(rb.check.d, 587.5, 1e-9, 'd'); near(rb.check.AsT, 2 * Math.PI * 25 * 25 / 4, 1e-6, 'AsT'); assert(rb.check.ok && rb.check.gov[1] <= 1);
assert(rb.sp <= rb.check.sMaxH && rb.check.sMaxH === Math.min(587.5 / 4, 150, 150));
// capacity shear by hand: Mpr± = As·1.25fy(d − a/2), a = As·1.25fy/(0.85f′c b); Ve = 2Mpr/ln + Vg, ln = 6000 − 600
const As = 2 * Math.PI * 25 * 25 / 4, a = As * 525 / (0.85 * 30 * 400), Mpr = As * 525 * (d - a / 2) / 1e6, Ve = 2 * Mpr * 1e3 / 5400 + 94.7;
near(rb.check.Ve, Ve, 0.01, 'Ve');
// two layers: a large moment in a narrow beam
const rb2 = AD.beam(Object.assign({}, B, { b: 300, h: 700 }), 30, 420, { Mpos: 300, Mneg: -520, Vu: 200, Tu: 0, Vg: 80 }, info, {});
assert(!rb2.fail, rb2.fail); assert(rb2.sec.nbTop2 > 0, 'second layer used: ' + rb2.label);
const bars2 = OS.rebarBars(rb2.sec), yTop = Math.max(...bars2.map(q => q[0])); assert(bars2.filter(q => q[0] > 0 && q[0] < yTop).length === rb2.sec.nbTop2);
assert(AD.beam(Object.assign({}, B, { b: 250, h: 400 }), 30, 420, { Mpos: 400, Mneg: -900, Vu: 300, Tu: 0, Vg: 80 }, info, {}).fail, 'too small → fail');

// ---- column hoops 600×600, cover 40: Ash/(s·bc) = max(0.3(Ag/Ach − 1)f′c/fyt, 0.09f′c/fyt) = 0.007101 (Pu ≤ 0.3Ag f′c)
const K = { name: 'K', shape: 'RectRC', mat: 'fc30', rebarMat: 'BJTS420', b: 600, h: 600, cover: 40, nbB: 5, nbH: 6, dia: 16, tie: 13 };
const hp = AD.columnHoops(K, { db: 16, dt: 13, nb: 5, nh: 6 }, 30, 420, 1500, AD.defaults);
near(hp.ratio, 0.3 * (360000 / 270400 - 1) * 30 / 420, 1e-9, 'Ash ratio');
assert.strictEqual(hp.legsX, 3); assert.strictEqual(hp.legsY, 4);   // alternate bars: ceil((n+1)/2)
near(hp.sAsh, Math.min(3 * Math.PI * 13 * 13 / 4 / (hp.ratio * 520), 4 * Math.PI * 13 * 13 / 4 / (hp.ratio * 520)), 1e-9, 's from Ash');
near(hp.so, Math.min(150, Math.max(100, 100 + (350 - 260) / 3)), 1e-9, 'so'); assert.strictEqual(hp.s, 75);   // min(150, 6·16 = 96, 130, 107.8) → 75 (25 mm steps)
const hp2 = AD.columnHoops(K, { db: 16, dt: 13, nb: 5, nh: 6 }, 30, 420, 4000, AD.defaults);   // Pu > 0.3Ag f′c → every bar supported, hx ≤ 200
assert(hp2.high && hp2.legsX === 5 && hp2.legsY === 6);

// ---- AISC 341-16 Table D1.1: WF400x200 (d 400, bf 200, tw 8, tf 13), Fy 250, Ry 1.5 → √(E/RyFy) = 23.09
const g = DS.steelGeo({ shape: 'ISteel', d: 400, bf: 200, tw: 8, tf: 13 });
const hd = AD.ductility(g, 250, 200000, 1.5, 'Beam', 0, 'hd'), md = AD.ductility(g, 250, 200000, 1.5, 'Beam', 0, 'md');
assert(!hd.ok && /bf\/2tf 7\.7 > 7\.4/.test(hd.msg[0]), hd.msg.join()); assert(md.ok);
assert.strictEqual(AD.Ry({ fy: 250 }), 1.5); assert.strictEqual(AD.Ry({ fy: 345 }), 1.1); assert.strictEqual(AD.Ry({ fy: 250, Ry: 1.3 }), 1.3);

// ---- lightest profile for a braced beam, M3 = 200 kNm, Fy 250, strength only: φMp = 0.9·Fy·Zx ≥ 200 kNm (web compact, Lb = 0)
const dem = [{ k: 'c', N: [0, 0, 0], V2: [50, 0, -50], M2: [0, 0, 0], M3: [-200, 100, -200] }];
const rs = AD.steel({ name: 'S', shape: 'ISteel', mat: 'BJ41' }, { fy: 250, E: 200000 }, 'Beam', dem, 6000, { seismic: 'none' });
const exp = OS.DB.profiles.slice().sort((p, q) => p.kgm - q.kgm).find(p => { const gg = DS.steelGeo({ shape: 'ISteel', d: p.d, bf: p.bf, tw: p.tw, tf: p.tf }), st = DS.steelStrength(gg, 250, 200000, 6000, 0); return st.phiMx >= 200 && st.phiV >= 50; });
assert.strictEqual(rs.profile, exp.name); assert(rs.check.r <= 1);
console.log('auto-design OK:', rb.label, '|', rb2.label, '|', 'hoops', hp.legsX + '×' + hp.legsY, '@', hp.s, '|', rs.profile);
