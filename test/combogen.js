// Load-combination generator (I1): factors of SNI 1726:2019 §4.2.2 / §4.2.3 (= ASCE 7-16 §2.3.1, §2.4.1, §12.4.2–12.4.3) by hand.
global.window = globalThis;
for (const f of ['model', 'geom', 'matlib', 'hinge', 'analysis']) require('../src/' + f + '.js');
const OS = globalThis.OS; OS.h = OS.h || (() => null); OS.Dlg = OS.Dlg || {};
require('../src/combogen.js');
const assert = require('assert'), CG = OS.ComboGen;
const M = OS.templateModel({ nx: 1, ny: 1, ns: 1 });
const sf = (c, n) => { const it = c.items.find(i => i.c === n); return it ? it.sf : 0; };
const get = (res, name) => { const c = res.combos.find(x => x.name === name); assert(c, 'missing ' + name + ' in ' + res.combos.map(x => x.name).join(' | ')); return c; };

// roles from the template: DEAD + SIDL dead, LIVE live, RSX / RSY earthquake
const r = CG.roles(M);
assert.deepStrictEqual(r.D, ['DEAD', 'SIDL']); assert.deepStrictEqual(r.L, ['LIVE']); assert.deepStrictEqual(r.EX, ['RSX']); assert.deepStrictEqual(r.EY, ['RSY']);

// SDS = 0.8, ρ = 1.3, Ω0 = 3: 1.2 + 0.2·0.8 = 1.36, 0.9 − 0.16 = 0.74
const o = { SDS: 0.8, rho: 1.3, Omega0: 3, service: true };
let res = CG.generate(M, o, r);
let c = get(res, '1.4D'); assert.strictEqual(sf(c, 'DEAD'), 1.4); assert.strictEqual(sf(c, 'SIDL'), 1.4); assert.strictEqual(c.items.length, 2);
c = get(res, '1.2D+1.6L'); assert.strictEqual(sf(c, 'DEAD'), 1.2); assert.strictEqual(sf(c, 'LIVE'), 1.6);
c = get(res, '(1.2+0.2SDS)D+ρ(EX+0.3EY)+1L'); assert.strictEqual(sf(c, 'DEAD'), 1.36); assert.strictEqual(sf(c, 'RSX'), 1.3); assert.strictEqual(sf(c, 'RSY'), 0.39); assert.strictEqual(sf(c, 'LIVE'), 1);
c = get(res, '(0.9−0.2SDS)D+ρ(EY+0.3EX)'); assert.strictEqual(sf(c, 'SIDL'), 0.74); assert.strictEqual(sf(c, 'RSY'), 1.3); assert.strictEqual(sf(c, 'RSX'), 0.39); assert.strictEqual(sf(c, 'LIVE'), 0);
c = get(res, 'Ω0: (1.2+0.2SDS)D+Ω0(EX+0.3EY)+1L'); assert.strictEqual(sf(c, 'RSX'), 3); assert.strictEqual(sf(c, 'RSY'), 0.9);
c = get(res, 'S: (1.0+0.14SDS)D+0.7ρ(EX+0.3EY)'); assert.strictEqual(sf(c, 'DEAD'), 1.112); assert.strictEqual(sf(c, 'RSX'), 0.91); assert.strictEqual(sf(c, 'RSY'), 0.273);
c = get(res, 'S: (1.0+0.105SDS)D+0.525ρ(EY+0.3EX)+0.75L'); assert.strictEqual(sf(c, 'DEAD'), 1.084); assert.strictEqual(sf(c, 'RSY'), 0.6825); assert.strictEqual(sf(c, 'LIVE'), 0.75);
c = get(res, 'S: (0.6−0.14SDS)D+0.7ρ(EX+0.3EY)'); assert.strictEqual(sf(c, 'DEAD'), 0.488);
// RS cases are ± envelopes: only 2 orthogonal variants → 2 + 2 seismic strength combos, 4 overstrength
assert.strictEqual(res.groups.strength.length, 2 + 4); assert.strictEqual(res.groups.overstrength.length, 4);
const env = get(res, 'ENV-STRENGTH'); assert.strictEqual(env.type, 'Envelope'); assert.strictEqual(env.items.length, 6);

// static earthquake cases are used with both signs: 2 directions × 2 × 2 signs = 8 variants
M.cases.push({ name: 'EQX', type: 'LinearStatic', loads: [{ pat: 'EQX', sf: 1 }] }, { name: 'EQY', type: 'LinearStatic', loads: [{ pat: 'EQY', sf: 1 }] });
const r2 = CG.roles(M); assert.deepStrictEqual(r2.EX, ['RSX', 'EQX']); assert.deepStrictEqual(r2.EY, ['RSY', 'EQY']);
r2.EX = ['EQX']; r2.EY = ['EQY'];
res = CG.generate(M, { SDS: 0.6, rho: 1 }, r2);
assert.strictEqual(res.groups.strength.length, 2 + 16);
c = get(res, '(0.9−0.2SDS)D+ρ(−EX−0.3EY)'); assert.strictEqual(sf(c, 'EQX'), -1); assert.strictEqual(sf(c, 'EQY'), -0.3); assert.strictEqual(sf(c, 'DEAD'), 0.78);
// without the orthogonal rule: one direction at a time, both signs
res = CG.generate(M, { orth: false }, r2); assert.strictEqual(CG.quakeTerms(M, r2, false).length, 4);

// apply: seismic data, drift check and RS scale Ie/R, generated combos replaced on a second run
const M2 = OS.templateModel({ nx: 1, ny: 1, ns: 1 }), n0 = M2.combos.length;
const a1 = CG.apply(M2, { system: 'S-SCBF', R: 6, Omega0: 2, Cd: 5, Ie: 1.25 }, null, true);
assert.strictEqual(M2.settings.seismic.system, 'S-SCBF'); assert.strictEqual(M2.settings.driftCd, 5); assert.strictEqual(M2.settings.driftIe, 1.25);
assert.strictEqual(M2.cases.find(x => x.name === 'RSX').scale, +(1.25 / 6).toFixed(6));
assert.strictEqual(M2.combos.length, n0 - 2 + a1.combos.length);   // the template's own '1.4D' and '1.2D+1.6L' are replaced by the generated ones
CG.apply(M2, { system: 'S-SCBF', R: 6, Omega0: 2, Cd: 5, Ie: 1.25, overstrength: false }, null, true);
assert(!M2.combos.some(x => /^Ω0/.test(x.name)), 'old generated combos replaced');
// system table: R, Ω0, Cd of SNI 1726:2019 Table 12 / ASCE 7-16 Table 12.2-1
const S = k => CG.system(k).slice(4, 7);
assert.deepStrictEqual(S('RC-SMF'), [8, 3, 5.5]); assert.deepStrictEqual(S('RC-IMF'), [5, 3, 4.5]); assert.deepStrictEqual(S('RC-OMF'), [3, 3, 2.5]);
assert.deepStrictEqual(S('S-SCBF'), [6, 2, 5]); assert.deepStrictEqual(S('S-OCBF'), [3.25, 2, 3.25]); assert.deepStrictEqual(S('S-EBF'), [8, 2, 4]); assert.deepStrictEqual(S('S-BRBF'), [8, 2.5, 5]);
console.log('combogen OK');
