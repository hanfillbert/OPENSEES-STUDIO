// U1: SNI 1726:2019 spectrum from SS, S1 and the site class — Fa / Fv interpolation, SDS / SD1, KDS.
global.window = globalThis; require('../src/model.js');
const OS = globalThis.OS, assert = require('assert'), near = (a, b, t, w) => assert(Math.abs(a - b) <= t, `${w}: ${a} vs ${b}`);
// table nodes
near(OS.siteSpectrum('SD', 0.5, 0.2).Fa, 1.4, 1e-12, 'Fa SD 0.5'); near(OS.siteSpectrum('SD', 0.5, 0.2).Fv, 2.2, 1e-12, 'Fv SD 0.2');
near(OS.siteSpectrum('SC', 2.0, 0.9).Fa, 1.2, 1e-12, 'Fa beyond the last column'); near(OS.siteSpectrum('SC', 2.0, 0.9).Fv, 1.4, 1e-12, 'Fv beyond the last column');
near(OS.siteSpectrum('SE', 0.1, 0.05).Fa, 2.4, 1e-12, 'Fa SE low'); near(OS.siteSpectrum('SE', 0.1, 0.05).Fv, 4.2, 1e-12, 'Fv SE low');
// interpolation SD: SS 0.8 → 1.2 + (1.1 − 1.2)·0.2 = 1.18; S1 0.35 → (2.0 + 1.9)/2 = 1.95
const r = OS.siteSpectrum('SD', 0.8, 0.35); near(r.Fa, 1.18, 1e-12, 'Fa interp'); near(r.Fv, 1.95, 1e-12, 'Fv interp');
near(r.SDS, 2 / 3 * 1.18 * 0.8, 1e-12, 'SDS'); near(r.SD1, 2 / 3 * 1.95 * 0.35, 1e-12, 'SD1'); near(r.Ts, r.SD1 / r.SDS, 1e-12, 'Ts'); assert.strictEqual(r.KDS, 'D');
// KDS: low hazard on rock → A; moderate with risk IV → C; S1 ≥ 0.75 → E / F
assert.strictEqual(OS.siteSpectrum('SB', 0.15, 0.05).KDS, 'A');
const m = OS.siteSpectrum('SC', 0.3, 0.06); assert.strictEqual(m.KDS, OS.siteSpectrum('SC', 0.3, 0.06, 'IV').KDS === 'C' ? 'B' : m.KDS); assert.strictEqual(OS.siteSpectrum('SC', 0.3, 0.06, 'IV').KDS, 'C');
assert.strictEqual(OS.siteSpectrum('SB', 1.5, 0.8).KDS, 'E'); assert.strictEqual(OS.siteSpectrum('SB', 1.5, 0.8, 'IV').KDS, 'F');
// SF → site-specific; SE high hazard flagged
assert(OS.siteSpectrum('SF', 1, 0.4).siteSpecific); assert(OS.siteSpectrum('SE', 1.2, 0.3).flags.length > 0);
console.log('site spectrum: SD SS 0.8 S1 0.35 →', r.SDS.toFixed(3), r.SD1.toFixed(3), 'KDS', r.KDS, '— OK');
