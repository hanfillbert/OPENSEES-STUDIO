// 10-storey RC building with perimeter shear walls (MVLEM_3D), NLTHA with El Centro 1940 N-S (real record).
//   A: beams and columns with LUMPED plastic hinges (ModIMKPeakOriented, Haselton & Deierlein 2008 via Section Tools)
//   B: beams and columns as FIBER elements (forceBeamColumn, 5 integration points)
// Units: kN, m, s (sections mm, materials MPa). Writes app/contoh/Gedung10_*.oss.json and test/b10a_val.py, test/b10b_val.py.
require('../src/model.js'); require('../src/geom.js'); require('../src/matlib.js'); require('../src/hinge.js'); require('../src/analysis.js');
const fs = require('fs'); const OS = globalThis.OS; OS.Dlg = OS.Dlg || {}; OS.h = OS.h || (() => null);
require('../src/sectools.js');
OS.RUNNER_PY = fs.readFileSync(__dirname + '/../src/runner.py', 'utf8');

const rec = fs.readFileSync(__dirname + '/../app/contoh/ElCentro1940_NS.txt', 'utf8').split('\n').filter(l => l && l[0] !== '#').map(l => l.trim().split(/\s+/).map(Number));
const rec2 = fs.readFileSync(__dirname + '/../app/contoh/ChiChi1999_CHY004-W.txt', 'utf8').split('\n').filter(l => l && l[0] !== '#').map(l => l.trim().split(/\s+/).map(Number)).filter(r => r[0] <= 120.0001);
const GM2 = { name: 'ChiChi1999-CHY004-W', type: 'TH', dt: 0.01, units: 'g', values: rec2.map(r => r[1]),
  note: 'Chi-Chi 1999, CHY004 W (PEER NGA-West2 RSN1181), resampled to 0.01 s, first 120 s; PGA 0.096 g (unscaled)' };
const GM = { name: 'ElCentro1940-NS', type: 'TH', dt: 0.02, units: 'g', values: rec.map(r => r[1]),
  note: 'Imperial Valley 18 May 1940, El Centro Terminal Substation, N-S (USGS, public domain); PGA 0.349 g, 53.74 s' };

function base(name, walls) {
  const M = OS.templateModel({ nx: 5, ny: 3, dx: 7, dy: 7, ns: 10, h1: 4, h: 3.5, walls: walls || 'perimeter', slab: 'SlabMembrane', name });
  M.name = name;
  // materials: f'c 35 MPa concrete, BJTS420 rebar (fy 420 MPa)
  const C = M.materials.find(m => m.name === 'fc30'); Object.assign(C, { name: 'fc35', fc: 35, E: Math.round(4700 * Math.sqrt(35)) });
  const rename = (o, k) => { if (o[k] === 'fc30') o[k] = 'fc35'; };
  M.shellSections.forEach(s => rename(s, 'mat'));
  // sections: columns 700x700 (16 D25) storeys 1-5, 600x600 (12 D22) storeys 6-10, beams 400x700 (4 D22 top + 4 D22 bottom)
  const K = M.frameSections.find(s => s.name === 'K400x400'), B = M.frameSections.find(s => s.name === 'B300x500');
  Object.assign(K, { name: 'K700', mat: 'fc35', b: 700, h: 700, nbB: 5, nbH: 5, dia: 25, cover: 40, tie: 13, sTie: 100, confK: 1.3 });
  const K6 = Object.assign(OS.clone(K), { name: 'K600', b: 600, h: 600, nbB: 4, nbH: 4, dia: 22 });
  Object.assign(B, { name: 'B400x700', mat: 'fc35', b: 400, h: 700, nbB: 4, nbH: 2, dia: 22, cover: 40, tie: 10, sTie: 125, confK: 1.15, mod: { A: 1, I2: 1, I3: 1, J: 1 } });
  M.frameSections.push(K6);
  const zOf = id => M.nodes.find(n => n.id === id).z, z5 = M.stories[5].elev + 1e-6;
  M.frames.forEach(f => { if (f.kind === 'Column') f.sec = Math.min(zOf(f.i), zOf(f.j)) < z5 - 0.01 ? 'K700' : 'K600'; else if (f.kind === 'Beam') f.sec = 'B400x700'; });
  // walls: 300 mm, MVLEM_3D, 8 macro-fibers, boundary elements 0.15 Lw with 2.5 %, web 0.35 %; vertical divisions auto (square mesh)
  Object.assign(M.shellSections.find(s => s.kind === 'Wall'), { model: 'MVLEM', t: 300, mat: 'fc35', nf: 8, rhoV: 0.0035, rhoB: 0.025, bFrac: 0.15, confK: 1.2, rebarMat: 'BJTS420', nv: 0 });
  Object.assign(M.shellSections.find(s => s.name === 'SlabMembrane'), { t: 130, mat: 'fc35' });
  M.functions = M.functions.filter(f => f.type !== 'TH').concat([GM, GM2]);
  const steps = GM.values.length - 1;
  M.cases = [
    { name: 'DEAD', type: 'LinearStatic', loads: [{ pat: 'Dead', sf: 1 }, { pat: 'SIDL', sf: 1 }] },
    { name: 'MODAL', type: 'Modal', nModes: 10 },
    { name: 'GRAV-NL', type: 'NonlinearStatic', loads: [{ pat: 'Dead', sf: 1 }, { pat: 'SIDL', sf: 1 }, { pat: 'Live', sf: 0.25 }], steps: 10 },
    { name: 'NLTHA-ElCentro-X', type: 'TimeHistory', prev: 'GRAV-NL', func: GM.name, dir: 'X', scale: 1, dt: 0.02, steps, damping: 0.05, tail: 5 },
    { name: 'NLTHA-ChiChi-X', type: 'TimeHistory', prev: 'GRAV-NL', func: GM2.name, dir: 'X', scale: 3.5, dt: 0.02, steps: Math.round(120 / 0.02), damping: 0.05, tail: 5 },
    // to failure: pushover to 5 % roof drift (first-mode pattern) and IDA (scaled records until drift > 10 % or non-convergence)
    { name: 'PUSH-COLLAPSE-X', type: 'Pushover', prev: 'GRAV-NL', dir: 'X', pattern: 'Modal', target: 0.05, steps: 1000 },
    { name: 'IDA-X', type: 'IDA', prev: 'GRAV-NL', dir: 'X', records: [GM.name, GM2.name], im: 'Sa', levels: '0.1 0.2 0.4 0.6 0.8 1.0 1.25 1.5 2.0', collapseDrift: 0.10, damping: 0.05, run: 'tidak' }
  ];
  M.combos = [];
  M.settings = Object.assign({}, M.settings, { meshSize: 10, intPts: 5, pdelta: true, loadSeg: 2, snaps: 300 });
  return M;
}

// A — lumped plastic hinges (IMK springs at both member ends; elastic member with EIy/EIg·(n+1)/n)
const A_ = base('Gedung 10 lantai - shear wall - sendi plastis (lumped IMK) - El Centro');
const hingeOf = (secName, t, MM) => {
  MM = MM || A_; const s = MM.frameSections.find(x => x.name === secName), r = OS.SecTools.imk(MM, s, t);
  if (r.error) throw new Error(secName + ': ' + r.error);
  const nm = 'IMK_' + secName; MM.materials.push(Object.assign({ name: nm }, r.mat));
  Object.assign(s, { behavior: 'Hinge', hingeMat: nm, mod: { A: 1, I2: r.mod, I3: r.mod, J: 1 }, hingeType: 'Auto' });
  console.log(`${secName}: My = ${r.bl.My.toFixed(0)} kNm, θp = ${r.hz.thp.toFixed(4)}, θpc = ${r.hz.thpc.toFixed(4)}, Mc/My = ${r.hz.McMy.toFixed(2)}, EIy/EIg = ${r.hz.EIr.toFixed(2)}`);
};
hingeOf('K700', { nu: 0.20, sTie: 100, legsX: 4, L: 3.5, n: 10, thu: 0.2, axis: 'z' });
hingeOf('K600', { nu: 0.12, sTie: 100, legsX: 4, L: 3.5, n: 10, thu: 0.2, axis: 'z' });
hingeOf('B400x700', { nu: 0.0, sTie: 125, legsX: 2, L: 7.0, n: 10, thu: 0.2, axis: 'z' });
// boundary columns on the wall edges as FIBER elements (B7): with lumped hinges their axial force would stay elastic and resist the wall
// overturning without limit — the pushover base shear then kept rising to about 0.9W
const fiberBE = (MM) => { const ids = new Set(OS.wallEdgeColumns(MM)); ['K700', 'K600'].forEach(n => { const s = MM.frameSections.find(x => x.name === n), c = OS.clone(s);
  delete c.hingeMat; delete c.hingeType; MM.frameSections.push(Object.assign(c, { name: n + '-BE', behavior: 'Fiber', mod: { A: 1, I2: 1, I3: 1, J: 1 } })); });
  MM.frames.forEach(f => { if (ids.has(f.id)) f.sec += '-BE'; }); return ids.size; };
console.log('A: boundary columns as fiber', fiberBE(A_));
A_.notes = 'Exercise: 10-storey RC frame + perimeter shear walls (MVLEM_3D). Columns on the wall edges are fiber elements (boundary columns, axial–flexure interaction). Other beams/columns: elastic members with lumped IMK plastic hinges ' +
  '(ModIMKPeakOriented, Haselton & Deierlein 2008; axial ratio assumed 0.20 for K700, 0.12 for K600). NLTHA El Centro 1940 N-S (unscaled), Rayleigh 5 %. Units kN-m-s.';

// B — fiber beams and columns
const B_ = base('Gedung 10 lantai - shear wall - fiber - El Centro');
B_.frameSections.forEach(s => { if (['K700', 'K600', 'B400x700'].includes(s.name)) Object.assign(s, { behavior: 'Fiber', hingeType: 'Auto' }); });
B_.notes = 'Exercise: same building; beams/columns as fiber forceBeamColumn elements (5 IP, Concrete02 confined/cover, Steel02). NLTHA El Centro 1940 N-S (unscaled). Units kN-m-s.';

// E — moment frame only (no shear walls), lumped IMK hinges: the frame carries all the lateral load, so hinges form
// in beams on many floors (strong-column / weak-beam); El Centro scaled ×1.5 and pushover to collapse
const E_ = base('Gedung 10 lantai - rangka tanpa dinding - sendi plastis (lumped IMK)', 'none');
hingeOf('K700', { nu: 0.20, sTie: 100, legsX: 4, L: 3.5, n: 10, thu: 0.2, axis: 'z' }, E_);
hingeOf('K600', { nu: 0.12, sTie: 100, legsX: 4, L: 3.5, n: 10, thu: 0.2, axis: 'z' }, E_);
hingeOf('B400x700', { nu: 0.0, sTie: 125, legsX: 2, L: 7.0, n: 10, thu: 0.2, axis: 'z' }, E_);
E_.cases.find(c => c.name === 'NLTHA-ElCentro-X').scale = 1.5;
E_.cases.find(c => c.name === 'MODAL').nModes = 12;
E_.notes = 'Exercise: 10-storey RC moment frame WITHOUT shear walls (5x3 bays @ 7 m), lumped IMK hinges at beam and column ends (Haselton & Deierlein 2008). The frame resists all lateral load, so plastic hinges spread over the beams of many floors. NLTHA El Centro x1.5 and Chi-Chi x3.5, pushover to 5 % drift. Units kN-m-s.';

// C / D — same buildings, walls as nonlinear layered shells (ASDShellQ4 + LayeredShell, ASDConcrete3D) instead of MVLEM_3D
const shellWalls = (M0, title) => { const M = JSON.parse(JSON.stringify(M0)); M.name = title;
  Object.assign(M.shellSections.find(s => s.kind === 'Wall'), { model: 'ShellLayered', shellEle: 'ASDShellQ4', ndModel: 'ASDConcrete3D', ndImplex: true, rhoV: 0.0035, rhoH: 0.0035, rhoB: 0.025, bFrac: 0.15, confK: 1.2, nCore: 4 });
  // IMPL-EX (B7): with the implicit ASDConcrete3D the El Centro NLTHA of model D stopped at t = 2.745 s (Newton could not follow the wall
  // cracking even with sub-steps and relaxed tolerance); with -implex it runs through (the step size then controls the accuracy)
  M.settings.meshSize = 1.0; M.notes = M0.notes.replace('MVLEM_3D', 'layered shells ASDShellQ4 + ASDConcrete3D (IMPL-EX), boundary zones 0.15 Lw with 2.5 %'); return M; };
const C_ = shellWalls(A_, 'Gedung 10 lantai - shear wall SHELL - sendi plastis'), D_ = shellWalls(B_, 'Gedung 10 lantai - shear wall SHELL - fiber');
const outName = { a: 'SendiPlastis', b: 'Fiber', c: 'SendiPlastis_DindingShell', d: 'Fiber_DindingShell', e: 'RangkaTanpaDinding_SendiPlastis' };
for (const [k, M] of [['a', A_], ['b', B_], ['c', C_], ['d', D_], ['e', E_]]) {
  const an = OS.buildAnalysis(M);
  console.log(k, JSON.stringify(an.stats), an.warnings.length ? an.warnings.slice(0, 5) : 'no warnings', 'hinges', an.hinges.length, 'mvlem', an.mvlem.length, 'shells', an.shells.length, 'BE sections', an.sections.filter(x => /-BE$/.test(x.name)).length);
  fs.writeFileSync(`${__dirname}/../app/contoh/Gedung10_${outName[k]}_ElCentro.oss.json`, JSON.stringify(M, null, 1));
  fs.writeFileSync(`${__dirname}/b10${k}_val.py`, OS.RUNNER_PY.replace('__MODEL_JSON__', () => JSON.stringify(an)));
}
