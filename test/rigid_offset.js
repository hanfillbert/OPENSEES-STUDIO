// Rigid end offsets: lengths from the connectivity, -jntOffset vectors, loads on rigid parts moved to the joints (equilibrium).
global.window = globalThis; for (const f of ['model', 'geom', 'matlib', 'hinge', 'analysis']) require('../src/' + f + '.js');
const OS = globalThis.OS, assert = require('assert');
const M = OS.templateModel({ nx: 1, ny: 1, ns: 1 });    // K400x400 columns, B300x500 beams, 6 m bays, 4 m storey (template)
M.settings.rigidZone = 0.5;
const A = OS.buildAnalysis(M), eleBy = {}; A.elements.forEach(e => { eleBy[e.tag] = e; });
const beam = A.frames.find(f => f.kind === 'Beam'), col = A.frames.find(f => f.kind === 'Column');
// beam end at a corner column 400 mm wide → end length 0.200 m, × 0.5 = 0.100 m at both ends; column top: beam depth 500 → 0.250 × 0.5 = 0.125 m, base: no beam
// (members are meshed into segments: the offset is on the first segment at end i and on the last segment at end j)
const segs = (fid) => A.frames.filter(f => f.fid === fid).sort((a, b) => a.seg - b.seg), bs = segs(beam.fid), cs = segs(col.fid);
assert.deepStrictEqual([bs[0].off[0], bs[bs.length - 1].off[1]], [0.1, 0.1]); assert(bs.slice(1, -1).every(f => !f.off), 'interior segments');
assert.strictEqual(cs[0].seg === cs[cs.length - 1].seg ? cs[0].off[1] : cs[cs.length - 1].off[1], 0.125); assert(!cs[0].off || cs[0].off[0] === 0);
const t = eleBy[beam.tag].transf.off; assert.strictEqual(Math.hypot(t[0], t[1], t[2]), 0.1); assert.strictEqual(beam.Lf, +(beam.L - 0.1).toFixed(5));
// load totals per pattern are the same with and without offsets (vertical sum of nodal + member loads over the flexible length)
const total = (A2) => { const out = {}; Object.entries(A2.patterns).forEach(([k, p]) => { let fz = 0; Object.values(p.nodal).forEach(v => { fz += v[2]; });
  p.ele.forEach(r => { const fr = A2.frames.find(f => f.tag === r[0]); if (!fr) return; const w = [0, 1, 2].map(i => r[1] * fr.axes.y[i] + r[2] * fr.axes.z[i] + r[3] * fr.axes.x[i]); fz += w[2] * (fr.Lf ?? fr.L); }); out[k] = +fz.toFixed(3); }); return out; };
const M0 = OS.templateModel({ nx: 1, ny: 1, ns: 1 }); const t0 = total(OS.buildAnalysis(M0)), t1 = total(A);
assert.deepStrictEqual(t1, t0); console.log('load totals', JSON.stringify(t1));
console.log('Rigid end offsets OK', A.rigidOffsets, 'members with offsets');
