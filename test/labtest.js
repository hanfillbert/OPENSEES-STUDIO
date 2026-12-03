// Laboratory test validation (V1–V2): loading protocols, path generation and comparison metrics.
global.window = globalThis;
require('../src/model.js'); const OS = globalThis.OS; require('../src/labtest.js'); const L = OS.Lab;
let fail = 0; const ok = (c, m) => { if (!c) { fail++; console.log('FAIL', m); } else console.log('ok  ', m); };
const near = (a, b, t, m) => ok(Math.abs(a - b) <= t, `${m}: ${a} ≈ ${b}`);
// ACI 374.1-05: 3 cycles per level, ratio within 1.25–1.5, last level = 0.035
const aci = L.aci374(0.002, 1.25, 0.035, 3);
ok(aci.every(r => r[1] === 3), 'ACI 374.1: three cycles per drift ratio'); near(aci[aci.length - 1][0], 0.035, 1e-12, 'ACI 374.1: last level 0.035');
ok(aci.slice(1, -1).every((r, i) => Math.abs(r[0] / aci[i][0] - 1.25) < 1e-9), 'ACI 374.1: successive levels × 1.25');
ok(L.aci374(0.002, 2, 0.035).slice(1, -1).every((r, i, a) => i === 0 || Math.abs(r[0] / a[i - 1][0] - 1.5) < 1e-9), 'ACI 374.1: factor capped at 1.5');
// FEMA 461: a(i+1) = 1.4 a(i), two cycles per step
const fe = L.fema461(0.0015, 0.03, 2);
ok(fe.every(r => r[1] === 2), 'FEMA 461: two cycles per step'); near(fe[1][0] / fe[0][0], 1.4, 1e-12, 'FEMA 461: ratio 1.4'); near(fe[fe.length - 1][0], 0.03, 1e-12, 'FEMA 461: ends at Δm');
ok(fe.length >= 10, 'FEMA 461: ≥ 10 steps from 0.0015 to 0.03 (' + fe.length + ')');
// table in drift %, with a pull-first level
const p = L.path({ protocol: 'table', punit: 'drift%', ptable: '0.5 2\n1.0 1 pull\n# comment\n2,1' });
ok(p.unit === 'drift' && JSON.stringify(p.v) === JSON.stringify([0.005, -0.005, 0.005, -0.005, -0.01, 0.01, 0.02, -0.02, 0]), 'table: drift % → drift ratio, push / pull, comments, commas');
const p2 = L.path({ protocol: 'table', punit: 'mm', pfirst: 'pull', ptable: '5 1\n10 1' }); ok(p2.unit === 'mm' && p2.v[0] === -5 && p2.v[2] === -10, 'table in mm, first half-cycle pull');
// history: two columns (time, displacement) in mm, dense
const hst = L.path({ protocol: 'history', punit: 'mm', phist: 't;d\n0;0\n1;2.5\n2;-2.5\n3;5' }); ok(hst.dense && hst.v.join() === '0,2.5,-2.5,5', 'history: second column, header skipped, dense path');
// metrics: elastic loop k = 1000 kN/m → K0 = 1000, net energy 0; elastic-perfectly-plastic loop → energy = 4·Fy·(umax − uy) per cycle
const d = [], f = []; [0.01, -0.01, 0.01, -0.01, 0].reduce((u0, u1) => { for (let i = 1; i <= 20; i++) { const u = u0 + (u1 - u0) * i / 20; d.push(u); f.push(1000 * u); } return u1; }, 0);
d.unshift(0); f.unshift(0); const me = L.metrics(d, f); near(me.K0, 1000, 1e-9, 'K0 of an elastic loop'); near(me.E, 0, 1e-9, 'net energy of an elastic loop'); near(me.Fpos, 10, 1e-9, 'peak +');
const ep = { d: [0], f: [0] }; let u = 0, F = 0; const Fy = 50, k = 10000; [0.02, -0.02, 0].forEach(t => { const n = 400, du = (t - u) / n; for (let i = 0; i < n; i++) { u += du; F = Math.max(-Fy, Math.min(Fy, F + k * du)); ep.d.push(u); ep.f.push(F); } });
const mep = L.metrics(ep.d, ep.f), uy = Fy / k; near(mep.E, Fy * (0.02 - uy + 0.04 - 2 * uy + 0.02 - 2 * uy) + Fy * Fy / (2 * k), 1e-9, 'EPP path 0 → +0.02 → −0.02 → 0: plastic work on the yield plateaus + elastic energy left');
const cmp = L.compare(ep, { d: ep.d, f: ep.f.map(v => 1.1 * v) }); near(cmp.rows[0][3], 10, 1e-9, 'compare: +10 % peak force'); near(cmp.rows[5][3], 10, 1e-6, 'compare: +10 % energy');
// readExp: three columns, mm and N, sign flip
const ex = L.readExp('step d F\n1 2 1000\n2 -2 -1000', { dUnit: 'mm', fUnit: 'N', flipF: true }); ok(ex.d[0] === 0.002 && ex.f[0] === -1, 'readExp: [step, d, F], mm → m, N → kN, flip F');
console.log(fail ? fail + ' FAILED' : 'all lab-test checks passed'); process.exit(fail ? 1 : 0);
