// C1: ground-motion tools — SDOF spectrum, wavelet (Al Atik & Abrahamson 2010), FFT, baseline, suite scaling, spectral matching.
global.window = globalThis;
for (const f of ['model', 'geom', 'matlib', 'hinge', 'analysis']) require('../src/' + f + '.js');
const OS = globalThis.OS; OS.h = () => null; OS.Dlg = {};
require('../src/gmtools.js');
const assert = require('assert'), GM = OS.GM, fs = require('fs');
const near = (a, b, tol, w) => assert(Math.abs(a - b) <= tol, `${w}: ${a} vs ${b}`);

// SDOF: harmonic resonance check — steady-state amplitude of u'' + 2ζωu' + ω²u = −ag, ag = sin(ωt): |u| = 1/(2ζω²)
{ const T = 0.5, w = 2 * Math.PI / T, dt = 0.002, n = 20000, ag = Array.from({ length: n }, (_, i) => Math.sin(w * i * dt)); const u = GM.sdof(ag, dt, T, 0.05);
  let m = 0; for (let i = n - 2000; i < n; i++) m = Math.max(m, Math.abs(u[i])); near(m, 1 / (2 * 0.05 * w * w), 0.002 / (w * w), 'resonant amplitude'); }
// wavelet: peak 1 near tj − Δt, ≈ zero area (velocity) and zero first moment
{ const dt = 0.005, n = 8000, T = 1, w = GM.wavelet(n, dt, T, 20, 0.05); let a = 0, mx = 0; for (let i = 0; i < n; i++) { a += w[i] * dt; mx = Math.max(mx, Math.abs(w[i])); }
  near(mx, 1, 1e-3, 'wavelet peak'); assert(Math.abs(a) < 1e-4, 'wavelet area ≈ 0: ' + a);
  // its response peaks in phase at tj (a local extremum at tj with ≥ 75 % of the global peak)
  const u = GM.sdof(w, dt, T, 0.05), p = GM.peak(u), k = Math.round(20 / dt); assert(Math.abs(u[k]) > 0.75 * Math.abs(p.u), 'response at tj'); assert(Math.abs(u[k + 1]) <= Math.abs(u[k]) + 1e-9 || Math.abs(u[k - 1]) <= Math.abs(u[k]) + 1e-9); }
// FFT round trip
{ const re = Float64Array.from({ length: 64 }, (_, i) => Math.sin(i) + 0.3 * i), im = new Float64Array(64), r0 = Array.from(re); GM.fft(re, im, false); GM.fft(re, im, true); r0.forEach((v, i) => near(re[i], v, 1e-9, 'fft')); }
// baseline: constant offset drift removed
{ const dt = 0.01, ag = Array.from({ length: 2000 }, (_, i) => 0.01 + 0.1 * Math.sin(i * 0.1)), I0 = GM.integrate(ag, dt), I1 = GM.integrate(GM.baseline(ag, dt, 3), dt);
  assert(Math.abs(I1.dEnd) < 0.01 * Math.abs(I0.dEnd) && Math.abs(I1.vEnd) < 0.1 * Math.abs(I0.vEnd), 'baseline'); }
// solver
{ const x = GM.solve([[4, 1], [2, 3]], [1, 2], 0); near(x[0], 0.1, 1e-12, 'solve x0'); near(x[1], 0.6, 1e-12, 'solve x1'); }

// synthetic record (enveloped filtered noise, baseline corrected) and SNI 1726 target SDS 0.8, SD1 0.5
let seed = 11; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5; };
const dt = 0.01, n = 2500; let ag = [], y = 0, y2 = 0;
for (let i = 0; i < n; i++) { const t = i * dt, env = t < 2 ? (t / 2) * (t / 2) : t < 10 ? 1 : Math.exp(-0.3 * (t - 10)); y = 0.8 * y + rnd(); y2 = 0.5 * y2 + y; ag.push(0.05 * env * y2); }
ag = GM.baseline(ag, dt, 3);
const s = OS.sniSpectrum(0.8, 0.5, 6), target = { T: s.T, Sa: s.Sa };
// the spectrum equals the existing record-spectrum routine of the Functions dialog (same integrator)
if (OS.respSpec) { const Ts = [0.1, 0.5, 2], a = GM.spectrum(ag, dt, Ts), b = OS.respSpec(ag, dt, Ts, 0.05); a.forEach((v, i) => near(v, b[i], 1e-9 * Math.max(1, v), 'spectrum')); }

// suite scaling: two records, suite mean ≥ target over 0.2T–1.5T
{ const ag2 = ag.map((v, i) => 0.6 * (ag[(i + 700) % n] || 0)); const sc = GM.scaleSuite([{ ag, dt }, { ag: ag2, dt }], target, { T1: 1, lo: 0.2, hi: 1.5, k: 1 });
  const m = Math.min(...sc.mean.map((v, i) => v / sc.target[i])); near(m, 1, 1e-9, 'suite mean min = 1.0 × target'); assert(sc.factors.every(f => f > 0)); }

// spectral matching (default pipeline): dense check over 150 periods within ±15 %, pre-scaled record far from the target first
const t0 = Date.now(), r = GM.match(ag, dt, target, { Tmin: 0.1, Tmax: 4 });
console.log(`match: ${r.iterations} it, ratio ${r.check.min.toFixed(3)}–${r.check.max.toFixed(3)} (mean ${r.check.mean.toFixed(3)}), ${Date.now() - t0} ms`);
assert(r.check.min > 0.85 && r.check.max < 1.15, 'matched within ±15 %'); near(r.check.mean, 1, 0.03, 'mean ratio'); assert.strictEqual(r.ag.length, n);
// periods below 10Δt are not matched
assert.strictEqual(GM.match(ag.slice(0, 600), 0.02, target, { Tmin: 0.05, Tmax: 1, method: 'frequency', maxIterF: 2 }).Tmin, 0.2);

// real records of the bundled example (El Centro 1940 NS, Δt 0.02 s; Chi-Chi 1999 CHY004 W, Δt 0.01 s)
const ex = __dirname + '/../app/contoh/Rangka5_Fiber_Pushover_NLTHA.oss.json';
if (fs.existsSync(ex) && process.env.GM_REAL !== '0') { const M = JSON.parse(fs.readFileSync(ex)), rs = M.functions.find(f => f.type === 'RS');
  M.functions.filter(f => f.type === 'TH').forEach(f => { const m = GM.match(f.values, f.dt, { T: rs.T, Sa: rs.Sa }, { Tmin: 0.1, Tmax: 4 });
    console.log(`${f.name}: ${m.Tmin.toFixed(2)}–${m.Tmax} s, ratio ${m.check.min.toFixed(3)}–${m.check.max.toFixed(3)}, PGA ${m.motion.PGA.toFixed(3)} g`);
    assert(m.check.min > 0.85 && m.check.max < 1.15, f.name + ' matched'); }); }
console.log('gmtools: OK');
