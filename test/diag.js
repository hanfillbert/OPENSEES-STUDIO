// U5: error messages with the object location, connectivity checks and the failure location of a case.
global.window = globalThis;
for (const f of ['model', 'geom', 'matlib', 'hinge', 'analysis', 'diag']) require('../src/' + f + '.js');
const OS = globalThis.OS; const assert = require('assert');
const M = OS.templateModel({ nx: 2, ny: 1, ns: 2, walls: 'none', slab: 'none' });
const col = M.frames.find(f => f.kind === 'Column' && Math.abs(OS.nodeById(M, f.i).x - 6) < 1e-6 && OS.nodeById(M, f.i).y === 0 && Math.max(OS.nodeById(M, f.i).z, OS.nodeById(M, f.j).z) > 6);
let w = OS.Diag.where(M, col.id).text; console.log(w);
assert(/^Column .* on Story2, grid B\/1 \(z 4\.00 → 7\.50 m\)$/.test(w), w);
const bm = M.frames.find(f => f.kind === 'Beam' && OS.nodeById(M, f.i).y === 0 && OS.nodeById(M, f.i).z === 4 && Math.min(OS.nodeById(M, f.i).x, OS.nodeById(M, f.j).x) === 0);
w = OS.Diag.where(M, bm.id).text; console.log(w); assert(/on Story1, grid 1, (A–B|B–A)$/.test(w), w);
// clean model: no connectivity issues
let A = OS.buildAnalysis(OS.clone(M)); assert.deepStrictEqual(OS.Diag.connectivity(M, A), [], 'clean model');
// a floating beam (touches nothing) and a column hanging from a beam with a free bottom end
const M2 = OS.clone(M);
const fl = OS.addFrame(M2, OS.getNode(M2, 20, 0, 4), OS.getNode(M2, 24, 0, 4), M2.frames[0].sec, 'Beam');
const hang = OS.addFrame(M2, OS.getNode(M2, 3, 0, 2), OS.getNode(M2, 3, 0, 4), col.sec, 'Column');
A = OS.buildAnalysis(OS.clone(M2));
const iss = OS.Diag.connectivity(M2, A); iss.forEach(i => console.log(i.level, i.msg));
const sep = iss.find(i => /separate part/.test(i.msg)); assert(sep && sep.level === 'error' && sep.ids.includes(fl.id), 'floating beam found');
const fe = iss.find(i => /bottom end/.test(i.msg)); assert(fe && fe.ids[0] === hang.id, 'free bottom end of the hanging column');
assert(OS.modelChecks(M2, A).some(c => /separate part/.test(c.msg)), 'in modelChecks');
// failure location from the runner's diag block
const tag = A.frames.find(f => f.fid === col.id).j, R = { model: { nodes: A.nodes, frames: A.frames }, cases: { PUSH: { ok: false, msg: 'stopped at step 3/10 (no convergence)', diag: { unbalance: [[tag, 12.5]], disp: [[tag, 0.31]] } }, DEAD: { ok: true } } };
const F = OS.Diag.failure(M2, R, 'PUSH'); console.log(F.rows);
assert(/did not converge/.test(F.hint) && F.rows.length === 1 && F.rows[0].ids.includes(col.id) && /Joint .* Story2, grid B\/1/.test(F.rows[0].text), 'failure row');
assert.strictEqual(OS.Diag.failure(M2, R, 'DEAD'), null);
console.log('diag: OK');
