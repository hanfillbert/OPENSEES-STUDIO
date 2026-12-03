// Two compact exercise models (5-storey RC moment frame, 4 x 3 bays @ 6 m, no walls) that run in minutes on a PC:
//   G: LUMPED plastic hinges, defined the new way (Frame Section › Behavior = Hinge › Automatic IMK from this section).
//      Weak beams / strong columns, pushover to 8 % roof drift → hinges spread over the beams of every floor and the
//      column bases, many reach CP and beyond (C / E); NLTHA Chi-Chi ×3 and El Centro ×2.
//   F: same frame with FIBER beams and columns (forceBeamColumn, 5 integration points, confined Concrete02 + Steel02).
// Units: kN, m, s (sections mm, materials MPa). Writes app/contoh/Rangka5_*.oss.json and test/b5{f,g}_val.py.
require('../src/model.js'); require('../src/geom.js'); require('../src/matlib.js'); require('../src/hinge.js'); require('../src/analysis.js');
const fs = require('fs'); const OS = globalThis.OS; OS.Dlg = OS.Dlg || {}; OS.h = OS.h || (() => null);
require('../src/sectools.js');
OS.RUNNER_PY = fs.readFileSync(__dirname + '/../src/runner.py', 'utf8');
const rd = f => fs.readFileSync(__dirname + '/../app/contoh/' + f, 'utf8').split('\n').filter(l => l && l[0] !== '#').map(l => l.trim().split(/\s+/).map(Number));
const GM = { name: 'ElCentro1940-NS', type: 'TH', dt: 0.02, units: 'g', values: rd('ElCentro1940_NS.txt').map(r => r[1]), note: 'Imperial Valley 1940, El Centro N-S (USGS, public domain); PGA 0.349 g' };
const r2 = rd('ChiChi1999_CHY004-W.txt').filter(r => r[0] <= 60.0001);
const GM2 = { name: 'ChiChi1999-CHY004-W', type: 'TH', dt: 0.01, units: 'g', values: r2.map(r => r[1]), note: 'Chi-Chi 1999 CHY004 W (PEER RSN1181), first 60 s; PGA 0.096 g unscaled' };

function frame(name, behavior) {
  const M = OS.templateModel({ nx: 4, ny: 3, dx: 6, dy: 6, ns: 5, h1: 4, h: 3.5, walls: 'none', slab: 'SlabMembrane', name });
  M.name = name;
  const C = M.materials.find(m => m.name === 'fc30'); Object.assign(C, { name: 'fc30', fc: 30, E: Math.round(4700 * Math.sqrt(30)) });
  const K = M.frameSections.find(s => s.name === 'K400x400'), B = M.frameSections.find(s => s.name === 'B300x500');
  // columns 600x600 12D22 (ρ = 1.3 %), beams 350x600 3D19 top + 3D19 bottom: ΣMnc/ΣMnb ≈ 2 → beam mechanism
  Object.assign(K, { name: 'K600', b: 600, h: 600, nbB: 4, nbH: 4, dia: 22, cover: 40, tie: 13, sTie: 100, legsX: 4, legsY: 4, confModel: 'Mander (from ties)' });
  Object.assign(B, { name: 'B350x600', b: 350, h: 600, nbB: 3, nbH: 2, dia: 19, cover: 40, tie: 10, sTie: 125, legsX: 2, legsY: 2, confModel: 'Mander (from ties)', mod: { A: 1, I2: 1, I3: 1, J: 1 } });
  M.frames.forEach(f => { if (f.kind === 'Column') f.sec = 'K600'; else if (f.kind === 'Beam') f.sec = 'B350x600'; });
  Object.assign(M.shellSections.find(s => s.name === 'SlabMembrane'), { t: 120 });
  [K, B].forEach(s => {
    if (behavior === 'Hinge') Object.assign(s, { behavior: 'Hinge', hingeSrc: 'Automatic IMK from this section', hingeMat: '(choose)', hinNu: s === K ? 0.12 : 0, hinL: s === K ? 3.5 : 6, hinN: 10, hinThu: 0.2, hinAxis: 'z', hingeEnds: 'both', hingeType: 'Auto' });
    else Object.assign(s, { behavior: 'Fiber', hingeType: 'Auto' });
  });
  M.functions = M.functions.filter(f => f.type !== 'TH').concat([GM, GM2]);
  M.cases = [
    { name: 'DEAD', type: 'LinearStatic', loads: [{ pat: 'Dead', sf: 1 }, { pat: 'SIDL', sf: 1 }] },
    { name: 'MODAL', type: 'Modal', nModes: 9 },
    { name: 'GRAV-NL', type: 'NonlinearStatic', loads: [{ pat: 'Dead', sf: 1 }, { pat: 'SIDL', sf: 1 }, { pat: 'Live', sf: 0.25 }], steps: 10 },
    { name: 'PUSH-X', type: 'Pushover', prev: 'GRAV-NL', dir: 'X', pattern: 'Modal', target: 0.08, steps: 800 },
    { name: 'NLTHA-ChiChi-X3', type: 'TimeHistory', prev: 'GRAV-NL', func: GM2.name, dir: 'X', scale: 3, dt: 0.01, steps: GM2.values.length - 1, damping: 0.05, tail: 3 },
    { name: 'NLTHA-ElCentro-X2', type: 'TimeHistory', prev: 'GRAV-NL', func: GM.name, dir: 'X', scale: 2, dt: 0.02, steps: GM.values.length - 1, damping: 0.05, tail: 3 },
    // the same record with modal damping (ζ = 5 % in 9 modes) and with Rayleigh on the INITIAL stiffness — to compare damping models
    { name: 'NLTHA-ElCentro-X2-MODAL', type: 'TimeHistory', prev: 'GRAV-NL', func: GM.name, dir: 'X', scale: 2, dt: 0.02, steps: GM.values.length - 1, damping: 0.05, tail: 3, dampType: 'Modal', dampModes: 9, run: 'tidak' },
    { name: 'NLTHA-ElCentro-X2-KINIT', type: 'TimeHistory', prev: 'GRAV-NL', func: GM.name, dir: 'X', scale: 2, dt: 0.02, steps: GM.values.length - 1, damping: 0.05, tail: 3, dampK: 'initial', dampModeI: 1, dampModeJ: 3, run: 'tidak' },
  ];
  M.combos = [];
  M.settings = Object.assign({}, M.settings, { meshSize: 10, intPts: 5, pdelta: true, loadSeg: 2, snaps: 300 });
  return M;
}
const G = frame('Rangka 5 lantai - sendi plastis IMK otomatis - pushover sampai CP', 'Hinge');
G.notes = 'Exercise: 5-storey RC moment frame (4x3 bays @ 6 m, h 4.0 / 3.5 m), f\'c 30 MPa, BJTS420. Columns K600 12D22, beams B350x600 3D19+3D19 (strong column / weak beam). ' +
  'Lumped plastic hinges at both ends of every beam and column: Frame Section › Behavior = Hinge › Automatic IMK from this section (Haselton & Deierlein 2008; ν = 0.12 columns, 0 beams). ' +
  'PUSH-X: first-mode pattern to 8 % roof drift — hinges form in the beams of all floors and the column bases and pass IO → LS → CP → C. NLTHA Chi-Chi ×3 and El Centro ×2. Units kN-m-s.';
const F = frame('Rangka 5 lantai - fiber (forceBeamColumn) - pushover dan NLTHA', 'Fiber');
F.notes = 'Exercise: the same 5-storey frame with FIBER beams and columns (forceBeamColumn, 5 Gauss-Lobatto points, confined core Mander + cover Concrete02, Steel02). ' +
  'Plastic hinges are not springs here: yielding spreads along the member (end integration points); see the fiber strain / crack maps and the hinge states from the end curvatures. Units kN-m-s.';
for (const [k, M, file] of [['g', G, 'Rangka5_SendiPlastis_IMKotomatis_PushoverSampaiCP'], ['f', F, 'Rangka5_Fiber_Pushover_NLTHA']]) {
  OS.syncAutoHinges(M);   // IMK_<section> materials created from the sections, as the app does when the section is opened / at Run
  const an = OS.buildAnalysis(JSON.parse(JSON.stringify(M)));
  console.log(k, JSON.stringify(an.stats), an.warnings.length ? an.warnings.slice(0, 5) : 'no warnings', 'hinges', an.hinges.length, 'IMK auto:', an.uniax ? an.uniax.filter(u => /IMK_/.test(u.name || '')).length : '');
  fs.writeFileSync(`${__dirname}/../app/contoh/${file}.oss.json`, JSON.stringify(M, null, 1));
  fs.writeFileSync(`${__dirname}/b5${k}_val.py`, OS.RUNNER_PY.replace('__MODEL_JSON__', () => JSON.stringify(an)));
}
