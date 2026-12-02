// Exercise: 1-storey 3D RC portal (fiber columns and beams) + every concrete model of the library (f'c 30 MPa).
// Change the concrete of the sections in Define > Frame Sections and rerun PUSH-X to compare. Units kN, m (materials MPa, sections mm).
require('../src/model.js'); require('../src/geom.js'); require('../src/matlib.js'); require('../src/hinge.js'); require('../src/analysis.js');
const fs = require('fs'); const OS = globalThis.OS;
const M = OS.templateModel({ nx: 1, ny: 1, ns: 1, walls: 'none', slab: 'SlabMembrane' });
for (const model of OS.Mat.models.Concrete.filter(x => x !== 'Elastic')) {
  const m = { name: 'C30-' + model, type: 'Concrete', model, fc: 30, E: 25743, nu: 0.2, gamma: 24, ec0: 0.002, ecu: 0.0035, ftRatio: 0.1, lambda: 0.1, fcuRatio: 0.2 };
  (OS.Mat.schema[model] || []).forEach(([k, , d]) => { if (m[k] === undefined) m[k] = d; });
  M.materials.push(m);
}
M.frameSections.forEach(s => { if (s.shape === 'RectRC' || s.shape === 'CircRC') { s.mat = 'C30-ConcreteCM'; s.behavior = 'Fiber'; s.confK = 1.3; } });
// column section copies with each confinement model (assign them to the columns to compare)
const col = M.frameSections.find(x => x.shape === 'RectRC' && x.b === x.h) || M.frameSections[0];
Object.assign(col, { sTie: 100, legsX: 2, legsY: 2, confModel: 'Factor K' });
for (const [suf, mode] of [['MANDER', 'Mander (from ties)'], ['CC01', 'ConfinedConcrete01'], ['FRP', 'FRP jacket']])
  M.frameSections.push(Object.assign(JSON.parse(JSON.stringify(col)), { name: col.name + '-' + suf, mat: 'C30-Concrete02', confModel: mode, frpT: 1.0, frpE: 230000, frpEu: 0.015, frpRc: 25 }));
M.cases = M.cases.filter(c => c.type !== 'TimeHistory' && c.name !== 'PUSH-X');
M.cases.push({ name: 'PUSH-X', type: 'Pushover', prev: null, dir: 'X', target: 0.02, steps: 200, pattern: 'Uniform' });
M.notes = 'Concrete exercise: all OpenSees concrete models of the library (f\'c 30 MPa) are defined as C30-<model>. ' +
  'Sections use C30-ConcreteCM with core confinement K = 1.3. Column copies -MANDER, -CC01 and -FRP show the confinement models (Mander from ties, ConfinedConcrete01, FRP jacket 1 mm CFRP). Change the section concrete or assign another column section and rerun PUSH-X to compare capacity curves. Units kN-m-s.';
const a = OS.buildAnalysis(M); console.log(a.warnings.length ? a.warnings : 'no warnings', M.cases.map(c => c.name).join(', '));
fs.writeFileSync(`${__dirname}/../app/contoh/Latihan_MaterialBeton_Pushover.oss.json`, JSON.stringify(M, null, 1));
