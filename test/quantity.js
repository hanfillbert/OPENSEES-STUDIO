// H5: material quantity estimate — hand check on a one-bay, one-story frame with a slab, an opening and a wall.
global.window = globalThis;
for (const f of ['model', 'geom', 'matlib', 'hinge', 'analysis']) require('../src/' + f + '.js');
const OS = globalThis.OS; OS.h = () => null; OS.Dlg = {};
for (const f of ['combogen', 'sectools', 'design', 'tables', 'quantity']) require('../src/' + f + '.js');
const assert = require('assert'), near = (a, b, tol, w) => assert(Math.abs(a - b) <= tol, `${w}: ${a} vs ${b}`), Q = OS.Qty;
const M = OS.templateModel({ nx: 1, ny: 1, ns: 1, dx: 6, dy: 5, h1: 4, walls: 'none' });   // 4 columns K400x400 (4 m), 4 beams B300x500, slab 6 × 5 m × 120 mm
const col = M.frameSections.find(s => s.name === 'K400x400'); col.sTie = 100; col.legsX = 3; col.legsY = 3;
const bm = M.frameSections.find(s => s.name === 'B300x500'); bm.sTie = 150;
const R = Q.compute(M), sum = k => R.items.filter(i => i.kind === k).reduce((a, i) => a, 0);
const C = R.items.filter(i => i.kind === 'Column'), B = R.items.filter(i => i.kind === 'Beam'), S = R.items.find(i => i.kind === 'Slab');
assert.strictEqual(C.length, 4); assert.strictEqual(B.length, 4);
// concrete: columns 0.4·0.4·4 each; beams 0.3·0.5 × (span − 0.4) (half a column at each end)
near(C[0].conc, 0.4 * 0.4 * 4, 1e-9, 'column concrete');
const spans = B.map(b => b.L).sort((a, c) => a - c); near(B.reduce((a, b) => a + b.conc, 0), 0.15 * (2 * (5 - 0.4) + 2 * (6 - 0.4)), 1e-9, 'beam concrete (clear spans)');
near(S.conc, 6 * 5 * 0.12, 1e-9, 'slab concrete');
// longitudinal bars: 12 bars D19 (4 per face: nbB = nbH = 4 → 12 around) × 4 m
const nbar = OS.rebarBars(col).length; near(C[0].long, nbar * Math.PI * 19 * 19 / 4 * 1e-6 * 4 * 7850, 1e-6, 'column bars');
// ties: 3 legs × (400 − 80) each way + hoop hooks 2 × 75 + 2 cross-ties × 2 hooks of 75 (6·10 = 60 < 75) at 100 mm over 4 m
const Lset = 3 * 320 + 3 * 320 + 2 * 75 + 2 * 2 * 75; near(C[0].ties, Lset * Math.PI * 25 / (100) * 1e-6 * 4 * 7850, 1e-6, 'column ties');
// formwork: column 4 × 0.4 × 4; slab soffit 30 m²
near(C[0].form, 1.6 * 4, 1e-9, 'column formwork'); near(S.form, 30, 1e-9, 'slab formwork');
assert(R.notes.some(n => /Slab120.*no reinforcement ratio/.test(n)), 'slab without ρ noted');
// an opening 1 × 2 m in the slab is deducted
const z = 4, nid = (x, y) => OS.getNode(M, x, y, z).id; M.areas.push({ id: 'aop1', nodes: [nid(1, 1), nid(2, 1), nid(2, 3), nid(1, 3)], kind: 'Opening', sec: '' });
near(Q.compute(M).items.find(i => i.kind === 'Slab').conc, (30 - 2) * 0.12, 1e-9, 'opening deducted');
// steel member: A × L × 7850
const M2 = OS.clone(M); M2.materials.push({ name: 'BJ41', type: 'Steel', fy: 250, fu: 410, E: 200000, gamma: 77 }); M2.frames.filter(f => f.kind === 'Beam').forEach(f => { f.sec = 'WF400x200'; });
if (!M2.materials.find(x => x.name === 'BJ41')) throw new Error('mat');
const st = Q.compute(M2).items.filter(i => i.kind === 'Beam'), A = 2 * 200 * 13 + (400 - 26) * 8;
near(st.reduce((a, i) => a + i.steel, 0), A * 1e-6 * 22 * 7850, 1e-6, 'steel weight');
// table: totals row and per-floor row
const T = Q.table(M); assert(T.rows.some(r => r[0] === 'TOTAL') && T.rows.some(r => r[0] === 'Per m² of floor'));
console.log('quantity: OK', T.rows.find(r => r[0] === 'TOTAL').slice(5, 13).join(' | '));
