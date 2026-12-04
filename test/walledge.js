// B7: columns standing on wall edges with Hinge / Elastic behaviour are flagged (their elastic axial force takes the wall overturning).
global.window = globalThis;
for (const f of ['model', 'geom', 'matlib', 'hinge', 'analysis']) require('../src/' + f + '.js');
const OS = globalThis.OS, assert = require('assert');
const M = OS.templateModel({ nx: 1, ny: 1, ns: 2, walls: 'core', slab: 'SlabMembrane' });
const K = M.frameSections.find(s => s.name === 'K400x400');
K.behavior = 'Fiber'; assert.strictEqual(OS.wallEdgeColumns(M).length, 0, 'fiber boundary columns are fine');
K.behavior = 'Elastic'; const ids = OS.wallEdgeColumns(M);
const wn = new Set(M.areas.filter(a => a.kind === 'Wall').flatMap(a => a.nodes)), exp = M.frames.filter(f => f.kind === 'Column' && wn.has(f.i) && wn.has(f.j)).length;
assert(exp > 0 && ids.length === exp, `edge columns ${ids.length} vs ${exp}`);
const chk = OS.modelChecks(M); assert(chk.some(c => c.level === 'warning' && /wall edges/.test(c.msg) && c.ids.length === exp), 'model check warning with the column ids');
const A = OS.buildAnalysis(OS.clone(M)); assert(A.warnings.some(w => /wall edges/.test(w)), 'analysis warning');
console.log(`walledge: OK — ${exp} wall-edge columns flagged`);
