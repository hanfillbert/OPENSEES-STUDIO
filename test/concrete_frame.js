// Builds a 1-storey RC frame per concrete model (fiber columns + beams using that concrete) and writes test/cf_<model>.py.
// Mock run: PYTHONPATH=test/mock python3 test/cf_<model>.py ; real run in CI.
require('../src/model.js'); require('../src/geom.js'); require('../src/matlib.js'); require('../src/hinge.js'); require('../src/analysis.js');
const fs = require('fs'); const OS = globalThis.OS; OS.RUNNER_PY = fs.readFileSync(__dirname + '/../src/runner.py', 'utf8');
const names = [];
for (const model of OS.Mat.models.Concrete.filter(m => m !== 'Elastic')) {
  const M = OS.templateModel({ nx: 1, ny: 1, ns: 1, walls: 'none', slab: 'SlabMembrane' });
  const m = { name: 'C-' + model, type: 'Concrete', model, fc: 30, E: 25743, nu: 0.2, gamma: 24, ec0: 0.002, ecu: 0.0035, ftRatio: 0.1, lambda: 0.1, fcuRatio: 0.2 };
  (OS.Mat.schema[model] || []).forEach(([k, , d]) => { if (m[k] === undefined) m[k] = d; });
  M.materials.push(m);
  M.frameSections.forEach(s => { if (s.shape === 'RectRC' || s.shape === 'CircRC') { s.mat = m.name; s.behavior = 'Fiber'; s.confK = model === 'FRPConfinedConcrete02' ? 1 : 1.3; } });
  M.loadCases = (M.loadCases || []).filter(c => c.type !== 'TimeHistory');
  M.loadCases.push({ name: 'PUSH-X', type: 'Pushover', prev: null, dir: 'X', target: 0.02, steps: 40, pattern: 'Uniform' });
  const a = OS.buildAnalysis(M);
  const used = a.uniax.filter(u => u.type === model || (u.type === 'Multiplier'));
  console.log(model.padEnd(22), 'uniax', a.uniax.length, 'using model:', used.length, a.warnings.length ? a.warnings.slice(0, 2) : '');
  const f = `cf_${model}`; names.push(f);
  fs.writeFileSync(`${__dirname}/${f}.py`, OS.RUNNER_PY.replace('__MODEL_JSON__', () => JSON.stringify(a)));
}
fs.writeFileSync(`${__dirname}/cf_list.txt`, names.join('\n'));
