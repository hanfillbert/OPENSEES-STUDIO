// Fiber section viewer: face strains → (ε0, κz, κy) → strain at any point; neutral axis; states (hand values).
global.window = globalThis; require('../src/model.js'); const OS = globalThis.OS; OS.h = OS.h || (() => null); require('../src/fiberview.js');
const FV = OS.FiberView, assert = require('assert'), near = (a, b, t = 1e-12) => assert(Math.abs(a - b) < t, a + ' vs ' + b);
// section 0.6 × 0.4 m (hy = 0.3, bz = 0.2); ε0 = −0.0005, κz = 0.01 1/m, κy = 0 → ε(+y) = −0.0005 − 0.003 = −0.0035, ε(−y) = +0.0025
const hy = 0.3, bz = 0.2, d0 = { e0: -0.0005, kz: 0.01, ky: 0 }, f = [FV.strainAt(d0, hy, 0), FV.strainAt(d0, -hy, 0), FV.strainAt(d0, 0, bz), FV.strainAt(d0, 0, -bz)];
near(f[0], -0.0035); near(f[1], 0.0025);
const d = FV.deformation(f, hy, bz); near(d.e0, -0.0005); near(d.kz, 0.01); near(d.ky, 0);
// neutral axis at y = ε0/κz = −0.05 m, across the full width
const na = FV.neutralAxis(d, hy, bz); near(na[0][0], -0.05, 1e-9); near(na[1][0], -0.05, 1e-9); near(Math.abs(na[0][1] - na[1][1]), 0.4, 1e-9);
const sp = { fc: 30000, E: 25743000, ft: 3000, ecu: 0.0035, fy: 420000, Es: 2e8 };
assert.strictEqual(FV.state(sp, -0.0035, false), 'crushed'); assert.strictEqual(FV.state(sp, 0.0002, false), 'cracked'); assert.strictEqual(FV.state(sp, 0.0025, true), 'yield (tension)'); assert.strictEqual(FV.state(sp, 0.002, true), 'elastic');
near(FV.stress(sp, -0.002, false), -30000, 1e-6); near(FV.stress(sp, 0.003, true), 420000);
console.log('Fiber viewer OK');
