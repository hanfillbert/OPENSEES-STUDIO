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
  M.cases = M.cases.filter(c => c.type !== 'TimeHistory' && c.name !== 'PUSH-X');
  M.cases.push({ name: 'PUSH-X', type: 'Pushover', prev: null, dir: 'X', target: 0.02, steps: 200, pattern: 'Uniform' });
  const a = OS.buildAnalysis(M);
  const used = a.uniax.filter(u => u.type === model || (u.type === 'Multiplier'));
  console.log(model.padEnd(22), 'uniax', a.uniax.length, 'using model:', used.length, a.warnings.length ? a.warnings.slice(0, 2) : '');
  const f = `cf_${model}`; names.push(f);
  fs.writeFileSync(`${__dirname}/${f}.py`, OS.RUNNER_PY.replace('__MODEL_JSON__', () => JSON.stringify(a)));
}
// confinement models on Concrete02 / ConcreteCM sections
for (const [base, mode] of [['Concrete02', 'Mander (from ties)'], ['Concrete02', 'ConfinedConcrete01'], ['Concrete02', 'FRP jacket'], ['ConcreteCM', 'Mander (from ties)']]) {
  const M = OS.templateModel({ nx: 1, ny: 1, ns: 1, walls: 'none', slab: 'SlabMembrane' });
  const m = { name: 'C-' + base, type: 'Concrete', model: base, fc: 30, E: 25743, nu: 0.2, gamma: 24, ec0: 0.002, ecu: 0.0035, ftRatio: 0.1, lambda: 0.1, fcuRatio: 0.2 };
  (OS.Mat.schema[base] || []).forEach(([k, , d]) => { if (m[k] === undefined) m[k] = d; }); M.materials.push(m);
  M.frameSections.forEach(s => { if (s.shape === 'RectRC') Object.assign(s, { mat: m.name, behavior: 'Fiber', confModel: mode, sTie: 100, legsX: 2, legsY: 2, frpT: 1.0, frpE: 230000, frpEu: 0.015 }); });
  M.cases = M.cases.filter(c => c.type !== 'TimeHistory' && c.name !== 'PUSH-X');
  M.cases.push({ name: 'PUSH-X', type: 'Pushover', prev: null, dir: 'X', target: 0.02, steps: 200, pattern: 'Uniform' });
  const a = OS.buildAnalysis(M); const f = `cf_conf_${base}_${mode.split(' ')[0]}`; names.push(f);
  console.log(f, a.warnings.length ? a.warnings.slice(0, 2) : '', a.uniax.filter(u => /Confined|Multiplier/.test(u.type)).length);
  fs.writeFileSync(`${__dirname}/${f}.py`, OS.RUNNER_PY.replace('__MODEL_JSON__', () => JSON.stringify(a)));
}
// diagnostic variants (material overrides)
for (const [tag, base, ov] of [['C04_ft0', 'Concrete04', { ftRatio: 0 }], ['C04_et001', 'Concrete04', { et: 0.001 }], ['C04_K1', 'Concrete04', {}, 1]]) {
  const M = OS.templateModel({ nx: 1, ny: 1, ns: 1, walls: 'none', slab: 'SlabMembrane' });
  const m = Object.assign({ name: 'C-' + tag, type: 'Concrete', model: base, fc: 30, E: 25743, nu: 0.2, gamma: 24, ec0: 0.002, ecu: 0.0035, ftRatio: 0.1 }, ov);
  (OS.Mat.schema[base] || []).forEach(([k, , d]) => { if (m[k] === undefined) m[k] = d; }); M.materials.push(m);
  M.frameSections.forEach(s => { if (s.shape === 'RectRC') Object.assign(s, { mat: m.name, behavior: 'Fiber', confK: tag === 'C04_K1' ? 1 : 1.3 }); });
  M.cases = M.cases.filter(c => c.type !== 'TimeHistory' && c.name !== 'PUSH-X');
  M.cases.push({ name: 'PUSH-X', type: 'Pushover', prev: null, dir: 'X', target: 0.02, steps: 200, pattern: 'Uniform' });
  const a = OS.buildAnalysis(M); const f = `cf_diag_${tag}`; names.push(f);
  console.log(f, JSON.stringify(a.uniax.filter(u => u.type === base).map(u => u.args)));
  fs.writeFileSync(`${__dirname}/${f}.py`, OS.RUNNER_PY.replace('__MODEL_JSON__', () => JSON.stringify(a)));
}
// shear walls: 3-storey 1x1 bay frame with perimeter walls — MVLEM_3D vs layered shells (ASDConcrete3D / PlasticDamage)
for (const [tag, ov] of [['MVLEM', { model: 'MVLEM', nf: 8, nv: 0 }], ['ShellASD', { model: 'ShellLayered', shellEle: 'ASDShellQ4', ndModel: 'ASDConcrete3D' }],
  ['ShellASDimplex', { model: 'ShellLayered', shellEle: 'ASDShellQ4', ndModel: 'ASDConcrete3D', ndImplex: true }], ['ShellPDC', { model: 'ShellLayered', shellEle: 'ShellDKGQ', ndModel: 'PlasticDamageConcretePlaneStress' }]]) {
  const M = OS.templateModel({ nx: 1, ny: 1, ns: 3, walls: 'perimeter', slab: 'SlabMembrane' });
  const w = M.shellSections.find(x => x.kind === 'Wall');
  Object.assign(w, { t: 250, mat: 'fc30', rebarMat: 'BJTS420', rhoV: 0.003, rhoH: 0.003, rhoB: 0.02, bFrac: 0.15, confK: 1.2 }, ov);
  M.settings.meshSize = 1.0;
  M.cases = M.cases.filter(c => c.type !== 'TimeHistory' && c.name !== 'PUSH-X');
  M.cases.push({ name: 'PUSH-X', type: 'Pushover', prev: 'GRAV-NL', dir: 'X', target: 0.01, steps: 200, pattern: 'Uniform' });
  const a = OS.buildAnalysis(M); const f = `cf_wall_${tag}`; names.push(f);
  console.log(f, a.warnings.slice(0, 3), 'walls', M.areas.filter(x => x.kind === 'Wall').length, 'shells', a.shells.length, 'mvlem', a.mvlem.length);
  fs.writeFileSync(`${__dirname}/${f}.py`, OS.RUNNER_PY.replace('__MODEL_JSON__', () => JSON.stringify(a)));
}
fs.writeFileSync(`${__dirname}/cf_list.txt`, names.join('\n'));
