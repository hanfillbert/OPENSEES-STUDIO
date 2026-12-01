// Exercise model: 3D RC frame + perimeter shear walls (MVLEM_3D), nonlinear time-history (NLTHA).
// Units: kN, m, s (sections mm, materials MPa). Writes app/contoh/Latihan_Portal3D_ShearWall_NLTHA.oss.json
// and test/exwall_val.py (the OpenSees script, run in CI with real OpenSees).
require('../src/model.js'); require('../src/geom.js'); require('../src/matlib.js'); require('../src/hinge.js'); require('../src/analysis.js');
const fs = require('fs'); const OS = globalThis.OS; OS.RUNNER_PY = fs.readFileSync(__dirname + '/../src/runner.py', 'utf8');

// ---- synthetic ground motion (for practice only — replace with a real record, e.g. from the PEER NGA database) ----
// Kanai-Tajimi filtered white noise (wg = 15.6 rad/s, zg = 0.6), Jennings envelope, PGA = 0.30 g, dt = 0.01 s, 20 s.
function synthGM() {
  let seed = 20261201; const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());
  const dt = 0.01, n = 2000, wg = 15.6, zg = 0.6;
  let x = 0, v = 0; const a = [];
  for (let i = 0; i < n; i++) { // ground filter: x'' + 2 zg wg x' + wg^2 x = -w(t); output = 2 zg wg x' + wg^2 x
    const w = gauss() / Math.sqrt(dt);
    const acc = -w - 2 * zg * wg * v - wg * wg * x; v += acc * dt; x += v * dt;
    const t = i * dt, env = t < 2 ? (t / 2) ** 2 : t < 10 ? 1 : Math.exp(-0.35 * (t - 10));
    a.push(env * (2 * zg * wg * v + wg * wg * x));
  }
  const mean = a.reduce((s, y) => s + y, 0) / n; for (let i = 0; i < n; i++) a[i] -= mean; // baseline
  const pga = Math.max(...a.map(Math.abs));
  return { name: 'GM-SYNTH-0.3g', type: 'TH', dt, units: 'g', values: a.map(y => +(0.30 * y / pga).toFixed(5)),
    note: 'Synthetic (Kanai-Tajimi + Jennings envelope), PGA 0.30 g. Practice only.' };
}

const M = OS.templateModel({ nx: 3, ny: 3, dx: 6, dy: 6, ns: 4, h1: 4, h: 3.5, walls: 'perimeter', slab: 'SlabMembrane',
  name: 'Latihan - Portal 3D + Shear Wall - NLTHA' });
M.name = 'Latihan - Portal 3D + Shear Wall - NLTHA';
// frames: nonlinear fiber columns and beams (forceBeamColumn, 5 IP)
M.frameSections.find(s => s.name === 'K400x400').behavior = 'Fiber';
Object.assign(M.frameSections.find(s => s.name === 'B300x500'), { behavior: 'Fiber', mod: { A: 1, I2: 1, I3: 1, J: 1 } });
// walls: MVLEM_3D, t = 250 mm, 8 macro-fibers, boundary elements 0.1 Lw at each end
Object.assign(M.shellSections.find(s => s.kind === 'Wall'), { model: 'MVLEM', t: 250, nf: 8, rhoV: 0.0025, rhoB: 0.02, bFrac: 0.1, confK: 1.2, rebarMat: 'BJTS420' });
M.functions = [synthGM()];
M.settings = Object.assign({}, M.settings, { meshSize: 10, intPts: 5, pdelta: true, loadSeg: 4 }); // force-based fiber elements: one element per member
M.cases = [
  { name: 'DEAD', type: 'LinearStatic', loads: [{ pat: 'Dead', sf: 1 }] },
  { name: 'MODAL', type: 'Modal', nModes: 6 },
  { name: 'GRAV-NL', type: 'NonlinearStatic', loads: [{ pat: 'Dead', sf: 1 }, { pat: 'SIDL', sf: 1 }, { pat: 'Live', sf: 0.25 }], steps: 10 },
  { name: 'NLTHA-X', type: 'TimeHistory', prev: 'GRAV-NL', func: 'GM-SYNTH-0.3g', dir: 'X', scale: 1, dt: 0.01, steps: 2000, damping: 0.05, tail: 2 }
];
M.combos = [];
M.notes = 'Exercise: 4-storey RC frame (3x3 bays, 6 m) with four 6 m perimeter shear walls (MVLEM_3D). ' +
  'NLTHA in X with a SYNTHETIC record (PGA 0.30 g), Rayleigh 5%. Units kN-m-s.';

const a = OS.buildAnalysis(M);
console.log(JSON.stringify(a.stats), a.warnings.length ? a.warnings : 'no warnings', 'MVLEM:', a.mvlem.length);
fs.writeFileSync(`${__dirname}/../app/contoh/Latihan_Portal3D_ShearWall_NLTHA.oss.json`, JSON.stringify(M, null, 1));
fs.writeFileSync(`${__dirname}/exwall_val.py`, OS.RUNNER_PY.replace('__MODEL_JSON__', () => JSON.stringify(a)));
