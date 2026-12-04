// F8: ACI 318-19 §18.8 joint shear of special moment frames — hand check of an interior and a roof joint of a 2 × 2-bay, 2-story frame.
global.window = globalThis;
for (const f of ['model', 'geom', 'matlib', 'hinge', 'analysis']) require('../src/' + f + '.js');
const OS = globalThis.OS; OS.h = () => null; OS.Dlg = {};
for (const f of ['tables', 'tables2']) require('../src/' + f + '.js');
const assert = require('assert'), near = (a, b, tol, w) => assert(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${w}: ${a} vs ${b}`);
const M = OS.templateModel({ nx: 2, ny: 2, ns: 2, walls: 'none', slab: 'SlabMembrane' }); OS.App = { M, undo: [] };
const cs = M.frameSections.find(s => s.name === 'K400x400'), bs = M.frameSections.find(s => s.name === 'B300x500'), fc = M.materials.find(m => m.name === cs.mat).fc;
const rows = OS.JointACI(M); assert(rows.length > 0);
const xs = [...new Set(M.nodes.map(n => n.x))].sort((a, b) => a - b), ys = [...new Set(M.nodes.map(n => n.y))].sort((a, b) => a - b), zs = [...new Set(M.nodes.map(n => n.z))].sort((a, b) => a - b);
const id = (x, y, z) => M.nodes.find(n => n.x === x && n.y === y && n.z === z).id;
const mid = rows.find(r => r.node === id(xs[1], ys[1], zs[1]) && r.dir === 'X'), roof = rows.find(r => r.node === id(xs[1], ys[1], zs[2]) && r.dir === 'X'), edge = rows.find(r => r.node === id(xs[0], ys[0], zs[1]) && r.dir === 'X');
// interior joint: continuous column, beams on both faces, transverse beams 300 ≥ 0.75·400 → γ = 1.7
assert(mid.contCol && mid.contBeam && mid.conf); assert.strictEqual(mid.gamma, 1.7); assert(!roof.contCol); assert.strictEqual(roof.gamma, 1.25);
assert(!edge.contBeam && !edge.conf); assert.strictEqual(edge.gamma, 1.0);
const Aj = 400 * Math.min(400, 300 + 400); near(mid.phiVn, 0.85 * 1.7 * Math.sqrt(fc) * Aj / 1000, 1e-9, 'φVn interior');
const bars = OS.rebarBars(bs), At = bars.filter(q => q[0] > 0).reduce((a, q) => a + q[2], 0), Ab = bars.filter(q => q[0] < 0).reduce((a, q) => a + q[2], 0), fy = M.materials.find(m => m.name === bs.rebarMat).fy;
near(mid.Tsum, 1.25 * fy * (At + Ab) / 1000, 1e-9, 'ΣT interior');
const d = bs.h - bs.cover - bs.tie - bs.dia / 2, Mpr = (A) => { const T = 1.25 * fy * A; return T * (d - T / (0.85 * fc * bs.b) / 2) * 1e-6; };
near(mid.Vcol, (Mpr(At) + Mpr(Ab)) / (zs[2] - zs[1] + zs[1] - zs[0]) * 2, 1e-9, 'Vcol = ΣMpr/Hc');
const t = OS.Tables.list.find(x => x.name === 'RC joint shear (ACI 318-19 §18.8)').build({ m: M }); assert.strictEqual(t.rows.length, rows.length);
console.log(`jointaci: OK — ${rows.length} joint checks; interior γ 1.7 Vu ${mid.Vu.toFixed(1)} / φVn ${mid.phiVn.toFixed(1)} kN, roof γ ${roof.gamma}, corner γ ${edge.gamma}`);
