// SFI-MVLEM wall section: SFI_MVLEM_3D elements with FSAM panels (ConcreteCM + SteelMPF), boundary / web ratios, no shear spring.
global.window = globalThis; for (const f of ['model', 'geom', 'matlib', 'hinge', 'analysis']) require('../src/' + f + '.js');
const OS = globalThis.OS, assert = require('assert');
const M = OS.templateModel({ nx: 2, ny: 1, ns: 3, walls: 'core' }), ws = M.shellSections.find(s => s.kind === 'Wall');
Object.assign(ws, { model: 'SFI-MVLEM', nf: 8, nv: 1, rhoV: 0.0025, rhoH: 0.003, rhoB: 0.02, bFrac: 0.25, confK: 1.2, rebarMat: M.materials.find(m => m.type === 'Rebar').name });
const A = OS.buildAnalysis(M), sfi = A.elements.filter(e => e.type === 'SFI_MVLEM_3D');
assert(sfi.length > 0 && !A.elements.some(e => e.type === 'MVLEM_3D'));
const fsam = A.nd.filter(n => n.type === 'FSAM'); assert.strictEqual(fsam.length, 2);
const [web, bnd] = fsam; const uni = (t) => A.uniax.find(u => u.tag === t);
assert.strictEqual(uni(web.args[3]).type, 'ConcreteCM'); assert.strictEqual(uni(web.args[1]).type, 'SteelMPF');
assert.deepStrictEqual([web.args[4], web.args[5], bnd.args[5], web.args[6], web.args[7]], [0.003, 0.0025, 0.02, 0.1, 0.01]);
assert(uni(bnd.args[3]).args[0] < uni(web.args[3]).args[0], 'boundary concrete confined (K = 1.2)');
const e = sfi[0]; assert.deepStrictEqual(e.mats, [bnd.tag, bnd.tag, web.tag, web.tag, web.tag, web.tag, bnd.tag, bnd.tag]);
assert(A.mvlem.every(w => w.sfi));
console.log('SFI-MVLEM build OK', sfi.length, 'elements');
