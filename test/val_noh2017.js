// Validation models — bare RC frames of Mohammad Noh et al. (2017), Eng. Struct. 150:599-621, §4.
// "Model 1" of the paper: distributed plasticity (nonlinearBeamColumn = forceBeamColumn, 5 integration points),
// fiber sections, Concrete01 core (K = 1.3) and cover, Steel02 bars with 1% hardening.
//   Experiment 1 = Stylianidis, specimen FBN (1:3 scale)   Experiment 2 = Pires, specimen M1 (2:3 scale)
// Units: kN, m (sections in mm, materials in MPa — as everywhere in OpenSees Studio).
// Writes app/contoh/Noh2017_Exp1_FBN_bare.oss.json and app/contoh/Noh2017_Exp2_M1_bare.oss.json
require('../src/model.js'); require('../src/geom.js'); require('../src/matlib.js'); require('../src/hinge.js'); require('../src/analysis.js');
const fs = require('fs'); const OS = globalThis.OS; OS.RUNNER_PY = fs.readFileSync(__dirname + '/../src/runner.py', 'utf8');

const SPEC = {
  Exp1: {
    file: 'Noh2017_Exp1_FBN_bare', title: 'Noh 2017 - Exp 1 (Stylianidis FBN) bare frame',
    L: 1.59, H: 1.06,                       // Table 5: axis-to-axis length, height (m)
    fc: 26.5, fy: 348, Es: 210000, b: 0.01, // Table 7 (MPa); fu from Table 6
    fu: 457,
    col: { b: 150, h: 150, n: 3, dia: 6, tie: 2.7 },   // 8Ø6 -> 3 bars per face
    beam: { b: 100, h: 200, n: 3, dia: 6, tie: 2.7 },  // 3Ø6 top + 3Ø6 bottom
    cover: 10,                              // ASSUMED clear cover (not given in the paper)
    P: 80,                                  // axial load per column (kN), §4.1
    dmax: 0.030,                            // max imposed displacement (m), §4.1
    ampsMM: [2.5, 5, 7.5, 10, 15, 20, 25, 30] // ASSUMED cycle amplitudes (mm), up to the reported 30 mm
  },
  Exp2: {
    file: 'Noh2017_Exp2_M1_bare', title: 'Noh 2017 - Exp 2 (Pires M1) bare frame',
    L: 2.25, H: 1.725,
    fc: 33.1, fy: 434, Es: 210000, b: 0.006, // Table 7 (Es not given for Exp 2 -> same as Exp 1)
    fu: 519,
    col: { b: 150, h: 150, n: 3, dia: 8, tie: 4 },     // 8Ø8
    beam: { b: 150, h: 200, n: 3, dia: 8, tie: 4 },    // 3Ø8 top + 3Ø8 bottom
    cover: 15,                              // ASSUMED
    P: 100,                                 // §4.1: 100 kN on both columns
    dmax: 0.100,                            // §4.1: cycles up to 100 mm
    ampsMM: [5, 10, 15, 20, 30, 40, 50, 60, 80, 100] // ASSUMED
  }
};

function make(k) {
  const S = SPEC[k];
  const M = OS.templateModel({ nx: 1, ny: 1, ns: 1, walls: 'none', slab: 'none', name: S.title });
  M.name = S.title;
  M.grids = { x: [{ id: 'A', c: 0 }, { id: 'B', c: S.L }], y: [{ id: '1', c: 0 }] };
  M.stories = [{ name: 'Base', elev: 0 }, { name: 'Top', elev: S.H }];
  const Ec = Math.round(4700 * Math.sqrt(S.fc)); // Table 7: Ec = 4700 sqrt(f'c)
  M.materials = [
    { name: 'C' + S.fc, type: 'Concrete', model: 'Concrete01', fc: S.fc, E: Ec, nu: 0.2, gamma: 24, ec0: 0.002, ecu: 0.0035, fcuRatio: 0.2, ftRatio: 0, lambda: 0.1 },
    { name: 'S' + S.fy, type: 'Rebar', model: 'Steel02', fy: S.fy, fu: S.fu, E: S.Es, nu: 0.3, gamma: 78.5, b: S.b, R0: 18, cR1: 0.925, cR2: 0.15 }
  ];
  const sec = (name, g) => ({ name, shape: 'RectRC', mat: 'C' + S.fc, rebarMat: 'S' + S.fy, b: g.b, h: g.h, cover: S.cover,
    nbH: g.n, nbB: g.n, dia: g.dia, tie: g.tie, behavior: 'Fiber', confK: 1.3, mod: { A: 1, I2: 1, I3: 1, J: 1 } });
  M.frameSections = [sec(`COL${S.col.b}x${S.col.h}`, S.col), sec(`BEAM${S.beam.b}x${S.beam.h}`, S.beam)];
  // beam: nbH = 2 -> only the top and bottom layers (3 + 3 bars)
  M.frameSections[1].nbH = 2;
  M.shellSections = []; M.areas = []; M.linkEls = []; M.links = [];
  // 2D frame in the global XZ plane: out-of-plane DOFs (uy, rx, rz) restrained at the top joints
  M.nodes = [
    { id: 'N1', x: 0, y: 0, z: 0, restraint: [1, 1, 1, 1, 1, 1] },
    { id: 'N2', x: S.L, y: 0, z: 0, restraint: [1, 1, 1, 1, 1, 1] },
    { id: 'N3', x: 0, y: 0, z: S.H, restraint: [0, 1, 0, 1, 0, 1] },
    { id: 'N4', x: S.L, y: 0, z: S.H, restraint: [0, 1, 0, 1, 0, 1] }
  ];
  const rel = { i: [0, 0, 0], j: [0, 0, 0] };
  M.frames = [
    { id: 'C1', i: 'N1', j: 'N3', sec: M.frameSections[0].name, kind: 'Column', angle: 0, rel },
    { id: 'C2', i: 'N2', j: 'N4', sec: M.frameSections[0].name, kind: 'Column', angle: 0, rel },
    { id: 'B1', i: 'N3', j: 'N4', sec: M.frameSections[1].name, kind: 'Beam', angle: 0, rel }
  ];
  M.patterns = [{ name: 'AXIAL', type: 'Dead', sw: 0 }, { name: 'PUSH', type: 'Quake', sw: 0 }];
  M.loads = { nodal: [{ node: 'N3', pat: 'AXIAL', F: [0, 0, -S.P, 0, 0, 0] }, { node: 'N4', pat: 'AXIAL', F: [0, 0, -S.P, 0, 0, 0] }], frame: [], area: [] };
  M.functions = [];
  M.massSource = { selfWeight: false, patterns: [{ pat: 'AXIAL', sf: 1 }], dirs: [true, false, false] };
  const drift = +(S.dmax / S.H).toFixed(6); // pushover 'target' < 0.2 is a roof drift ratio
  const amps = S.ampsMM.map(a => +(a / (S.dmax * 1000)).toFixed(4)).join(' ');
  M.cases = [
    { name: 'GRAV-AXIAL', type: 'NonlinearStatic', loads: [{ pat: 'AXIAL', sf: 1 }], steps: 10 },
    { name: 'MODAL', type: 'Modal', nModes: 3 },
    { name: 'PUSH-MONO', type: 'Pushover', prev: 'GRAV-AXIAL', dir: 'X', pattern: 'Uniform', target: drift, steps: 300 },
    { name: 'PUSH-CYCLIC', type: 'Pushover', prev: 'GRAV-AXIAL', dir: 'X', pattern: 'Uniform', target: drift, steps: 3000,
      protocol: 'cyclic', amps, cycles: 1 }
  ];
  M.combos = [];
  M.diaphragms = {};
  M.monitors = [];
  M.settings = Object.assign({}, M.settings, { meshSize: 10, intPts: 5, pdelta: false }); // paper: geometric transformation not stated -> Linear
  M.notes = `Validation of ${S.title} after Mohammad Noh et al. (2017) Eng. Struct. 150:599-621, Section 4 / Model 1. ` +
    `Units kN-m (sections mm, materials MPa). Assumed (not in the paper): clear cover ${S.cover} mm, cycle amplitudes ${S.ampsMM.join(', ')} mm (1 cycle each).`;
  return { M, S };
}

// Variants run in CI (sensitivity study): A = as delivered (fiber beam, no P-Delta)
//   B = fiber beam + P-Delta, C = elastic beam (hinges forced into the columns), no P-Delta
for (const k of Object.keys(SPEC)) {
  const kk = k.toLowerCase(), out = (tag, M) => fs.writeFileSync(`${__dirname}/${kk}${tag}_val.py`, OS.RUNNER_PY.replace('__MODEL_JSON__', () => JSON.stringify(OS.buildAnalysis(M))));
  let { M } = make(k); M.settings.pdelta = true; out('b', M);
  ({ M } = make(k)); M.frameSections[1].behavior = 'Elastic'; out('c', M);
}
for (const k of Object.keys(SPEC)) {
  const { M, S } = make(k);
  const a = OS.buildAnalysis(M);
  console.log(k, JSON.stringify(a.stats), a.warnings.length ? a.warnings : 'no warnings');
  fs.writeFileSync(`${__dirname}/../app/contoh/${S.file}.oss.json`, JSON.stringify(M, null, 1));
  fs.writeFileSync(`${__dirname}/${k.toLowerCase()}_val.py`, OS.RUNNER_PY ? OS.RUNNER_PY.replace('__MODEL_JSON__', () => JSON.stringify(a)) : '');
}
