// SNI 1726 §7.8.6 drift check: elastic drifts × Cd/Ie, limit Δa/ρ; nonlinear results not amplified.
global.window = globalThis;
require('../src/model.js'); const OS = globalThis.OS; OS.h = OS.h || (() => null); require('../src/tables.js');
const T = OS.Tables, assert = require('assert');
const m = { settings: { driftLimit: 0.02, driftCd: 5.5, driftIe: 1.25, driftRho: 1.3 } };
const st = [{ name: 'S1', z: 4, driftX: 0.004, driftY: -0.001 }, { name: 'S2', z: 8, driftX: 0.003, driftY: 0.002 }];
const R = { cases: { EQX: { caseType: 'LinearStatic', stories: st }, NL: { caseType: 'Pushover', stories: st, curve: {} } }, combos: {} };
const sd = T.list.find(t => t.name === 'Story drifts'), dc = T.list.find(t => t.name === 'Drift check: all cases & combinations');
let o = sd.build({ r: R.cases.EQX, m, R, key: 'EQX' });
// 0.004·5.5/1.25 = 0.0176 > 0.02/1.3 = 0.01538 → EXCEEDS ; 0.003·4.4 = 0.0132 → OK
assert.deepStrictEqual(o.rows.map(r => [r[0], r[5], r[6]]), [['S2', 0.0132, 'OK'], ['S1', 0.0176, 'EXCEEDS']]);
o = sd.build({ r: R.cases.NL, m, R, key: 'NL' });   // nonlinear: no amplification, 0.004 < 0.01538
assert.deepStrictEqual(o.rows.map(r => r[5]), ['OK', 'OK']);
o = dc.build({ R, m }); const ex = o.rows.find(r => r[0] === 'EQX'), nl = o.rows.find(r => r[0] === 'NL');
assert(ex[6] === 4.4 && ex[7] === 0.0176 && ex[8] === 0.01538 && ex[10] === 'EXCEEDS', ex); assert(nl[6] === '—' && nl[10] === 'OK', nl);
console.log('Drift Cd/Ie check OK');
