// Shear-critical RC column: shear spring (zeroLength + Hysteretic) at the column top; Vn and the Elwood–Moehle drift checked by hand.
global.window = globalThis; for (const f of ['model', 'geom', 'matlib', 'hinge', 'analysis']) require('../src/' + f + '.js');
const OS = globalThis.OS, assert = require('assert');
const M = OS.templateModel({ nx: 1, ny: 1, ns: 1 });
const cs = M.frameSections.find(s => s.name === 'K400x400');
Object.assign(cs, { shearSpring: 'ya', shNu: 0.2, sTie: 150, legsX: 2, legsY: 2, behavior: 'Elastic' });
const A = OS.buildAnalysis(M);
const zl = A.elements.filter(e => e.role === 'shear');
const cols = M.frames.filter(f => f.sec === 'K400x400');
assert.strictEqual(zl.length, cols.length, 'one spring per column');
assert.strictEqual(A.shearSprings.length, cols.length);
// hand check: b = h = 400, cover 40, tie 10, dia 19 -> d = 400-40-10-9.5 = 340.5; Ag = 160000; f'c = 30; Nu = 0.2 Ag f'c
const d = 340.5, Ag = 160000, fc = 30, Nu = 0.2 * Ag * fc, Av = 2 * Math.PI * 25;
const Vc = 0.17 * (1 + Nu / (14 * Ag)) * Math.sqrt(fc) * 400 * d, Vs = Av * 420 * d / 150, Vn = (Vc + Vs) / 1000;
const rho2 = Av / (400 * 150), v = Vn * 1000 / (400 * d), drift = Math.max(0.01, 0.03 + 4 * rho2 - v / (40 * Math.sqrt(fc)) - 0.2 / 40);
const s = A.shearSprings[0];
assert(Math.abs(s.Vn2 - Vn) < 0.05, `Vn ${s.Vn2} vs ${Vn}`); assert.strictEqual(s.Vn2, s.Vn3);
assert(Math.abs(s.drift2 - drift) < 1e-4, `drift ${s.drift2} vs ${drift}`);
const e = zl[0], hy = e.mats.filter(t => A.uniax.find(u => u.tag === t && u.type === 'Hysteretic'));
assert.strictEqual(hy.length, 2, 'two horizontal shear directions');
const h = A.uniax.find(u => u.tag === hy[0]);
assert(Math.abs(h.args[2] - Vn) < 0.01 && Math.abs(h.args[4] - 0.2 * Vn) < 0.01 && h.args[5] > h.args[3] && h.args[3] > h.args[1]);
// vertical (dir 3) and rotations are rigid
assert(![3, 4, 5, 6].some(k => hy.includes(e.mats[k - 1])));
// beams with shearSpring are ignored with a warning
const M2 = OS.templateModel({ nx: 1, ny: 1, ns: 1 }); M2.frameSections.find(s => s.name === 'B300x500').shearSpring = 'ya';
const A2 = OS.buildAnalysis(M2); assert(!A2.elements.some(e => e.role === 'shear') && A2.warnings.some(w => /Shear springs/.test(w)));
console.log('shear spring OK Vn =', Vn.toFixed(1), 'kN, drift =', drift.toFixed(4));
