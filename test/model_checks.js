// Check Model: free / coincident joints, duplicate and zero-length frames, truss-only joints, mass, concrete sign; merge joints.
global.window = globalThis; for (const f of ['model', 'geom', 'matlib', 'hinge', 'analysis']) require('../src/' + f + '.js');
const OS = globalThis.OS, assert = require('assert');
const M = OS.templateModel({ nx: 1, ny: 1, ns: 1 });
let c = OS.modelChecks(M, OS.buildAnalysis(M)); assert(!c.some(x => x.level !== 'info'), JSON.stringify(c));
const n0 = M.nodes[0], f0 = M.frames[0];
M.nodes.push({ id: 'nFree', x: 50, y: 50, z: 0, restraint: [0, 0, 0, 0, 0, 0] });           // free joint
M.nodes.push({ id: 'nDup', x: n0.x, y: n0.y, z: n0.z + 0.0004, restraint: [0, 0, 0, 0, 0, 0] }); // coincident with joint 0
M.frames.push(Object.assign({}, f0, { id: 'fDup', i: f0.j, j: f0.i }));                      // same joints as frame 0
M.frames.push(Object.assign({}, f0, { id: 'fZero', i: n0.id, j: 'nDup' }));                    // zero length (0.4 mm)
c = OS.modelChecks(M, null); const txt = c.map(x => x.level + ':' + x.msg).join('\n');
assert(c.find(x => /not connected/.test(x.msg)).ids.includes('nFree'));
assert(c.find(x => /on top of another/.test(x.msg)).ids.includes('nDup'));
assert(c.find(x => /share both end joints/.test(x.msg)).ids.includes('fDup'));
assert(c.find(x => x.level === 'error' && /zero length/.test(x.msg)).ids.includes('fZero'), txt);
assert.strictEqual(OS.mergeJoints(M), 1); assert(!M.nodes.some(n => n.id === 'nDup')); assert.strictEqual(M.frames.find(f => f.id === 'fZero').j, n0.id);
// truss-only joint: a truss to a new joint whose rotations are free → singular
const M2 = OS.templateModel({ nx: 1, ny: 1, ns: 1 }); const tr = Object.assign({}, M2.frameSections[0], { name: 'TR', behavior: 'Truss' }); M2.frameSections.push(tr);
M2.nodes.push({ id: 'nT', x: -2, y: 0, z: 0, restraint: [1, 1, 1, 0, 0, 0] }); M2.frames.push({ id: 'fT', i: 'nT', j: M2.frames[0].j, sec: 'TR', kind: 'Brace', angle: 0, rel: { i: [0, 0, 0], j: [0, 0, 0] } });
c = OS.modelChecks(M2, OS.buildAnalysis(M2)); assert(c.find(x => x.level === 'error' && /only to trusses/.test(x.msg)).ids.includes('nT'), JSON.stringify(c));
// concrete with a negative f′c
const M3 = OS.templateModel({ nx: 1, ny: 1, ns: 1 }); M3.materials.find(m => m.type === 'Concrete').fc = -30;
assert(OS.modelChecks(M3, null).some(x => x.level === 'error' && /positive/.test(x.msg)));
console.log('Model checks OK');
