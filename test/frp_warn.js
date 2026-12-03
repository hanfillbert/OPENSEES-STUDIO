// ACI 440.2R-17 §12.1 check: fl/f'c >= 0.08 for an FRP jacket to count as confinement (hand values in the comments).
global.window = globalThis;
for (const f of ['model', 'geom', 'matlib']) require('../src/' + f + '.js');
const OS = globalThis.OS, assert = require('assert');
const M = OS.templateModel({ nx: 1, ny: 1, ns: 1 }), fc = M.materials.find(m => m.type === 'Concrete'); fc.fc = 30;
const base = { shape: 'RectRC', mat: fc.name, rebarMat: M.materials.find(m => m.type === 'Rebar').name, b: 500, h: 500, nbB: 4, nbH: 4, dia: 19, cover: 40, tie: 10, sTie: 100, confModel: 'FRP jacket', frpE: 230000, frpEu: 0.015 };
// rectangular 500x500, tj = 1 mm: εfe = 0.55·0.015 = 0.00825, D = √2·500 = 707.1 → fl = 2·230000·1·0.00825/707.1 = 5.367 MPa → 0.179
let sc = OS.Mat.sectionConcrete(M, Object.assign({ name: 'R1' }, base, { frpT: 1 }), fc);
assert(Math.abs(sc.info.flRatio - 0.1789) < 1e-3, sc.info.flRatio); assert(!sc.info.frpWarn);
// tj = 0.3 mm → fl = 1.610 MPa → 0.0537 < 0.08 → warning
sc = OS.Mat.sectionConcrete(M, Object.assign({ name: 'R2' }, base, { frpT: 0.3 }), fc);
assert(Math.abs(sc.info.flRatio - 0.05367) < 1e-4, sc.info.flRatio); assert(/0\.08/.test(sc.info.frpWarn));
// circular D = 600, tj = 0.3, k = 0.6: fl = 2·230000·0.3·0.6·0.015/600 = 2.07 MPa → 0.069 < 0.08
sc = OS.Mat.sectionConcrete(M, Object.assign({ name: 'C1' }, base, { shape: 'CircRC', D: 600, frpT: 0.3 }), fc);
assert(Math.abs(sc.info.flRatio - 0.069) < 1e-4, sc.info.flRatio); assert(sc.info.frpWarn);
console.log('FRP fl/fc check OK');
