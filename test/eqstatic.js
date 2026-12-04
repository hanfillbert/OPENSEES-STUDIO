// I4: automatic equivalent lateral force (SNI 1726:2019 §7.8 = ASCE 7-16 §12.8): Ta, Cu·Ta, Cs limits, k, Cvx, Fx at the centre of mass + accidental torsion.
global.window = globalThis;
for (const f of ['model', 'geom', 'matlib', 'hinge', 'analysis']) require('../src/' + f + '.js');
const OS = globalThis.OS; OS.h = () => null; OS.Dlg = {};
for (const f of ['combogen', 'sectools', 'design', 'tables', 'tables2', 'report3d', 'report']) require('../src/' + f + '.js');
const assert = require('assert'), near = (a, b, tol, w) => assert(Math.abs(a - b) <= tol, `${w}: ${a} vs ${b}`);
// ---- the formula against the report's hand check (RC SMF, hn 7.5 m, SDS 0.8, SD1 0.5, R 8, W 1717.9 kN, T 0.653 s → CuTa 0.400, Cs 0.1)
const o = OS.eqStatic({ SDS: 0.8, SD1: 0.5, TL: 6, R: 8, Ie: 1, W: 1717.9, hn: 7.5, T: 0.653, sys: 'RC-SMF' }), r = OS.Report.staticV({ SDS: 0.8, SD1: 0.5, TL: 6, R: 8, Ie: 1, W: 1717.9, hn: 7.5, T: 0.653, sys: 'RC-SMF' });
['Ta', 'CuTa', 'Cs', 'V'].forEach(k => near(o[k], r[k], 1e-9, k)); near(o.T, r.Tuse, 1e-12, 'T used');
near(o.k, 1, 0, 'k at T = 0.4'); near(OS.eqStatic({ SDS: 1, SD1: 1, R: 8, hn: 60, T: 1.5, sys: 'S-SMF' }).k, 1.5, 1e-12, 'k interpolated');
near(OS.eqStatic({ SDS: 1, SD1: 1, R: 8, hn: 200, T: 9, sys: 'S-SMF' }).k, 2, 0, 'k ≥ 2.5 s');
// S1 ≥ 0.6 g floor: 0.5·S1/(R/Ie)
near(OS.eqStatic({ SDS: 1.0, SD1: 0.3, S1: 0.8, R: 8, Ie: 1, hn: 60, T: 4, sys: 'S-SMF' }).CsMin, 0.05, 1e-12, 'Cs ≥ 0.5 S1/(R/Ie)');
// T > TL: SD1·TL/(T²·R/Ie)
{ const q = OS.eqStatic({ SDS: 1.0, SD1: 0.6, TL: 4, R: 8, Ie: 1, hn: 300, T: 5, sys: 'custom' }); near(q.CsMax, 0.6 * 4 / (q.T * q.T * 8), 1e-12, 'Cs beyond TL'); }
// Cu table: interpolated between SD1 0.15 (1.6) and 0.2 (1.5)
near(OS.eqStatic({ SDS: 0.5, SD1: 0.175, R: 8, hn: 10 }).Cu, 1.55, 1e-12, 'Cu interpolated');

// ---- model: 2×1 bays, 3 stories, rigid diaphragms, auto EQX (+5 %) and EQY (−5 %)
const M = OS.templateModel({ nx: 2, ny: 1, ns: 3, walls: 'none' });
OS.ComboGen.apply(M, { SDS: 0.8, SD1: 0.5, R: 8, Ie: 1 }, null, true); M.settings.seismic.system = 'RC-SMF';
const px = M.patterns.find(p => p.name === 'EQX'), py = M.patterns.find(p => p.name === 'EQY'); Object.assign(px, { auto: 'SNI 1726 §7.8', dir: 'X', ecc: 0.05 }); Object.assign(py, { auto: 'SNI 1726 §7.8', dir: 'Y', ecc: -0.05, T: 0.3 });
const a = OS.buildAnalysis(OS.clone(M)), ax = a.autoSeismic.find(q => q.pat === 'EQX'), ay = a.autoSeismic.find(q => q.pat === 'EQY');
assert(ax && ay, 'both patterns'); const g = M.settings.g || 9.81;
near(ax.W, a.totalMass * g - (a.stories[0].nodes || []).reduce((s, t) => s + (a.masses[t] || 0) * g, 0), 1e-2, 'W = seismic weight above the base');
const hn = Math.max(...M.stories.map(s => s.elev)) - Math.min(...M.stories.map(s => s.elev)), ref = OS.eqStatic({ SDS: 0.8, SD1: 0.5, R: 8, Ie: 1, hn, W: ax.W, sys: 'RC-SMF' });
near(ax.V, ref.V, 1e-3, 'V (T = Ta)'); near(ax.rows.reduce((s, q) => s + q.Fx, 0), ax.V, 1e-2, 'ΣFx = V'); near(ay.T, 0.3, 1e-12, 'input T below CuTa used');
// Cvx: wx·hx^k / Σ
const sk = ax.rows.reduce((s, q) => s + q.w * Math.pow(q.h, ax.k), 0); ax.rows.forEach(q => near(q.Cvx, q.w * Math.pow(q.h, ax.k) / sk, 1e-5, 'Cvx ' + q.story));
// loads at the diaphragm masters with torsion: X with +e → Mz = −Fx·e; Y with −e → Mz = Fy·(−e)
ax.rows.forEach(q => { const d = a.diaphragms.find(x => x.story === q.story), F = a.patterns.EQX.nodal[d.master]; near(F[0], q.Fx, 1e-3, 'Fx at master'); near(F[5], -q.Fx * q.e, 1e-2, 'Mz X'); assert(q.e > 0); });
ay.rows.forEach(q => { const d = a.diaphragms.find(x => x.story === q.story), F = a.patterns.EQY.nodal[d.master]; near(F[1], q.Fx, 1e-3, 'Fy at master'); near(F[5], q.Fx * q.e, 1e-2, 'Mz Y'); assert(q.e < 0); });
// plan size normal to X loading = Y extent
const ys = M.nodes.map(n => n.y); near(ax.rows[0].e, 0.05 * (Math.max(...ys) - Math.min(...ys)), 1e-4, 'e = 5 % of the Y extent');
// ---- table
OS.App = { M, R: null, undo: [], sel: new Set() }; const e = OS.Tables.list.find(x => x.name === 'Auto seismic loads (SNI 1726 §7.8)'); assert.strictEqual(e.build({ m: M }).rows.length, ax.rows.length + ay.rows.length);
// ---- not ticked → no loads
px.auto = undefined; py.auto = undefined; assert.strictEqual(OS.buildAnalysis(OS.clone(M)).autoSeismic.length, 0);
console.log(`eqstatic: W ${ax.W.toFixed(1)} kN, T ${ax.T.toFixed(3)} s, Cs ${ax.Cs.toFixed(4)}, V ${ax.V.toFixed(1)} kN, k ${ax.k} — OK`);
