// Steel material library (phase G1): arguments of Steel4, UVCuniaxial, SteelFractureDI, Hardening, Dodd_Restrepo and
// ReinforcingSteel with buckling / fatigue options; writes test/steel_lib_cases.json for the OpenSees check (tools/test_steel_lib.py).
global.window = globalThis; for (const f of ['model', 'matlib']) require('../src/' + f + '.js');
const OS = globalThis.OS, Mat = OS.Mat, assert = require('assert'), fs = require('fs');
const mk = (type, model, extra) => { const m = Object.assign({ name: model, type, model, E: 200000 }, extra); (Mat.schema[model] || []).forEach(([k, , d]) => { if (m[k] === undefined) m[k] = d; }); return m; };
const cases = [];
const S4 = mk('Steel', 'Steel4', { fy: 355 }); let d = Mat.uniax(S4);
assert.deepStrictEqual(d.args, [355000, 200000000, '-kin', 0.01, 20, 0.9, 0.15, '-mem', 50]); cases.push(['Steel4 kin', d]);
const S4b = mk('Steel', 'Steel4', { fy: 355, s4iso: 'ya', s4bi: 0.003, s4rhoi: 1.34, s4bl: 0.0002, s4Ri: 3, s4lyp: 1, s4ult: 'ya', fu: 490, s4Ru: 2 }); d = Mat.uniax(S4b);
assert.deepStrictEqual(d.args.slice(7), ['-iso', 0.003, 1.34, 0.0002, 3, 1, '-ult', 490000, 2, '-mem', 50]); cases.push(['Steel4 iso+ult', d]);
const U = mk('Steel', 'UVCuniaxial', {}); Mat.uvcKeys.forEach((k, i) => { U[k] = Mat.uvcPresets['A992 Gr. 50 (W14X82 web)'][i]; }); d = Mat.uniax(U);
// wiki example (MPa): 210740 378.83 122.63 19.74 143.49 248.14 2 31638.00 277.32 1548.60 9.04 — here stresses in kN/m²
assert.deepStrictEqual(d.args.map((x, i) => [0, 1, 2, 4, 7, 9].includes(i) ? +(x / 1000).toFixed(4) : x), [210740, 378.83, 122.63, 19.74, 143.49, 248.14, 2, 31638, 277.32, 1548.6, 9.04]); cases.push(['UVC A992', d]);
const F = mk('Steel', 'SteelFractureDI', { fy: 345 }); d = Mat.uniax(F);
assert.strictEqual(d.args.length, 15); assert.strictEqual(d.args[11], 690000); assert.strictEqual(d.args[13], 115000); cases.push(['SteelFractureDI', d]);
const H = mk('Steel', 'Hardening', { fy: 355 }); d = Mat.uniax(H); assert.deepStrictEqual(d.args, [200000000, 355000, 0, 2000000]); cases.push(['Hardening', d]);
const DR = mk('Rebar', 'Dodd_Restrepo', { fy: 420, fu: 630, eps_sh: 0.01, eps_ult: 0.1, Esh: 4000 }); const dr = Mat.doddRestrepo(DR);
// εshi = (0.1 + 0.05)/6 = 0.025; p = 4000·0.09/210 = 1.7143; fshi = 630 − 210·(0.075/0.09)^1.7143
const fshi = 630 - 210 * Math.pow(0.075 / 0.09, 4000 * 0.09 / 210); assert(Math.abs(dr.eshi - 0.025) < 1e-9 && Math.abs(dr.fshi - fshi) < 1e-3, JSON.stringify(dr));
d = Mat.uniax(DR); assert.strictEqual(d.args.length, 8); cases.push(['Dodd_Restrepo', d]);
const RS = mk('Rebar', 'ReinforcingSteel', { fy: 420, fu: 630, rsBuck: 'DMBuck (Dhakal–Maekawa)', lsr: 8, rsFat: 'ya' }); d = Mat.uniax(RS);
assert.deepStrictEqual(d.args.slice(6), ['-DMBuck', 8, 1, '-CMFatigue', 0.26, 0.506, 0.389]); cases.push(['ReinforcingSteel DMBuck+CMFatigue', d]);
const RG = mk('Rebar', 'ReinforcingSteel', { fy: 420, fu: 630, rsBuck: 'GABuck (Gomes–Appleton)', lsr: 8 }); d = Mat.uniax(RG);
assert.deepStrictEqual(d.args.slice(6), ['-GABuck', 8, 1, 0, 0.5]); cases.push(['ReinforcingSteel GABuck', d]);
assert(['Steel4', 'UVCuniaxial', 'SteelFractureDI', 'Hardening'].every(k => Mat.models.Steel.includes(k)) && ['Dodd_Restrepo', 'Steel4'].every(k => Mat.models.Rebar.includes(k)));
fs.writeFileSync(__dirname + '/steel_lib_cases.json', JSON.stringify(cases));
console.log('steel library OK', cases.length, 'materials');
