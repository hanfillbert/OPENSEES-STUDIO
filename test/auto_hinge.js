// Automatic IMK hinges from frame sections (no material defined by hand) → buildAnalysis creates IMK_<section>.
require('../src/model.js'); require('../src/geom.js'); require('../src/matlib.js'); require('../src/hinge.js'); globalThis.OS.Dlg = globalThis.OS.Dlg || {}; require('../src/sectools.js'); require('../src/analysis.js');
const OS = globalThis.OS;
const M = OS.templateModel({ nx: 2, ny: 1, ns: 2, walls: 'none', slab: 'SlabMembrane' });
let n = 0;
M.frameSections.forEach(s => { if (['RectRC', 'CircRC'].includes(s.shape)) { s.behavior = 'Hinge'; s.hingeMat = '(choose)'; n++; } });
const a = OS.buildAnalysis(M);
const auto = M.materials.filter(m => m.autoFrom);
console.log('RC sections set to Hinge:', n, '| auto IMK materials:', auto.map(m => `${m.name} My=${m.Fy_pos} Ke=${m.Ke} thp=${m.dp_pos}`).join('; '));
console.log('hinge warnings:', a.warnings.filter(w => /hinge/i.test(w)));
if (auto.length !== n) { console.error('FAIL'); process.exit(1); }
// a section with a user-chosen material must not be overwritten
const s0 = M.frameSections.find(s => s.behavior === 'Hinge'); M.materials.push({ name: 'MyIMK', type: 'Uniaxial', model: 'ElasticPP', E: 1e5, epsy: 0.01 });
s0.hingeSrc = undefined; s0.hingeMat = 'MyIMK'; OS.buildAnalysis(M);
if (s0.hingeMat !== 'MyIMK' || s0.hingeSrc !== undefined && s0.hingeSrc !== 'Choose a material') { console.error('FAIL user material overwritten'); process.exit(1); }
console.log('OK');
