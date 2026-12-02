// Writes test/concrete_cases.json: every concrete model of the material library with fc = 30 MPa,
// unconfined (K = 1) and confined (K = 1.3), as the exact OpenSees argument lists the app generates.
// tools/test_concrete.py runs them in the real OpenSees (testUniaxialMaterial).
require('../src/model.js'); require('../src/matlib.js'); const OS = globalThis.OS, Mat = OS.Mat;
const out = [];
for (const model of Mat.models.Concrete.filter(m => m !== 'Elastic')) {
  const m = { name: 'c', type: 'Concrete', model, fc: 30, E: 25743, nu: 0.2, ec0: 0.002, ecu: 0.0035, ftRatio: 0.1, lambda: 0.1, fcuRatio: 0.2 };
  (Mat.schema[model] || []).forEach(([k, , d]) => { if (m[k] === undefined) m[k] = d; });
  for (const K of [1, 1.3]) { if (model === 'FRPConfinedConcrete02' && K > 1) continue; const d = Mat.uniax(m, K); out.push({ model, K, type: d.type, args: d.args, pre: d.pre }); }
}
// FRP variants
for (const mode of ['Ultimate', 'None']) { const m = { type: 'Concrete', model: 'FRPConfinedConcrete02', fc: 30, E: 25743, frpMode: mode }; (Mat.schema.FRPConfinedConcrete02).forEach(([k, , d]) => { if (m[k] === undefined) m[k] = d; }); const d = Mat.uniax(m, 1); out.push({ model: 'FRPConfinedConcrete02/' + mode, K: 1, type: d.type, args: d.args, pre: d.pre }); }
// section confinement models (core fiber material): square, rectangular and circular RC columns
const Mdl = OS.newEmptyModel ? OS.newEmptyModel() : { materials: OS.defaultMaterials() };
const c30 = { name: 'c30', type: 'Concrete', model: 'Concrete02', fc: 30, E: 25743, nu: 0.2, ec0: 0.002, ecu: 0.0035, ftRatio: 0.1, lambda: 0.1, fcuRatio: 0.2 };
const rebar = (Mdl.materials || []).find(x => x.type === 'Rebar') || { name: 'BJTS420', type: 'Rebar', fy: 420, E: 200000 };
Mdl.materials = [c30, rebar];
const secs = [
  { name: 'Sq500', shape: 'RectRC', mat: 'c30', rebarMat: rebar.name, b: 500, h: 500, cover: 40, nbB: 4, nbH: 4, dia: 22, tie: 10, sTie: 100, legsX: 2, legsY: 2 },
  { name: 'R400x700', shape: 'RectRC', mat: 'c30', rebarMat: rebar.name, b: 400, h: 700, cover: 40, nbB: 3, nbH: 5, dia: 22, tie: 10, sTie: 100, legsX: 2, legsY: 2 },
  { name: 'C600', shape: 'CircRC', mat: 'c30', rebarMat: rebar.name, D: 600, cover: 40, nbars: 12, dia: 22, tie: 10, sTie: 80 }];
for (const sec of secs) for (const mode of OS.Mat.confModels) {
  const s = Object.assign({ confModel: mode, confK: 1.3, frpT: 1.0, frpE: 230000, frpEu: 0.015, frpK: 0.6 }, sec);
  const d = OS.Mat.sectionConcrete(Mdl, s, c30).core;
  out.push({ model: `SEC ${sec.name} ${mode}`, K: 'sec', type: d.type, args: d.args, pre: d.pre, fccInfo: OS.Mat.mander(s, Mdl).fcc });
}
require('fs').writeFileSync(__dirname + '/concrete_cases.json', JSON.stringify(out, null, 1));
out.forEach(o => console.log(o.model.padEnd(28), 'K=' + o.K, o.type, JSON.stringify(o.args.map(x => typeof x === 'number' ? +x.toPrecision(5) : x)), o.pre ? JSON.stringify(o.pre) : ''));
