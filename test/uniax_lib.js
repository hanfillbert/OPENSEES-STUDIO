// Writes test/uniax_cases.json: every model of type "Uniaxial" with the parameter-calculator values (direct input:
// Fy 300 kN(m), dy 0.005, Fc/Fy 1.15, θp 0.03, θpc 0.1) as the exact OpenSees arguments the app generates.
require('../src/model.js'); require('../src/matlib.js'); const OS = globalThis.OS, Mat = OS.Mat;
const out = [];
for (const model of Mat.models.Uniaxial) {
  const m = { name: 'u', type: 'Uniaxial', model, E: 60000, fy: 300, fc: 30, ec0: 0.002, ecu: 0.0035, ftRatio: 0.1, lambda: 0.1, fcuRatio: 0.2 };
  (Mat.schema[model] || []).forEach(([k, , d]) => { if (m[k] === undefined) m[k] = d; });
  const r = Mat.calc(m, { src: 'Direct input', Fy: 300, dy: 0.005, McMy: 1.15, thp: 0.03, thpc: 0.1, thu: 0.2, res: 0.2, lam: 1, Fd: 500, vref: 0.5, alphaV: 0.35, Kel: 1e5, gap: 0.01 });
  Object.assign(m, r.set);
  if (model === 'MinMax') { out.push({ model, type: 'MinMax', inner: Mat.uniax({ type: 'Uniaxial', model: 'Steel02', fy: 300, E: 60000 }), args: Mat.uniax(m).args }); continue; }
  const d = Mat.uniax(m); out.push({ model, type: d.type, args: d.args, rate: !!d.rate });
}
require('fs').writeFileSync(__dirname + '/uniax_cases.json', JSON.stringify(out, null, 1));
out.forEach(o => console.log(o.model.padEnd(20), o.type, JSON.stringify(o.args).slice(0, 140)));
