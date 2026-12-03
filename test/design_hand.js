// Hand-calculation check of the design module: prints the app values (JSON) for one beam, one RC column and one steel column.
global.window = globalThis;
require('../src/model.js'); require('../src/geom.js'); require('../src/matlib.js'); require('../src/hinge.js'); require('../src/analysis.js');
const OS = globalThis.OS; OS.h = OS.h || (() => null); OS.Dlg = OS.Dlg || {}; require('../src/sectools.js'); require('../src/design.js');
const M = OS.templateModel({ nx: 1, ny: 1, ns: 1 }); OS.App = { M };
const fc = M.materials.find(m => m.type === 'Concrete'); Object.assign(fc, { fc: 30, E: Math.round(4700 * Math.sqrt(30)) });
const B = { name: 'B350x600', shape: 'RectRC', mat: fc.name, rebarMat: 'BJTS420', b: 350, h: 600, nbB: 3, nbH: 2, dia: 19, cover: 40, tie: 10, sTie: 125, legsX: 2 };
const rb = M.materials.find(m => m.name === 'BJTS420') || M.materials.find(m => m.type === 'Rebar'); rb.fy = 420; B.rebarMat = rb.name;
const beam = OS.Design.beamCheck(B, 30, 420, { Mpos: 120, Mneg: -160, Vu: 150, Tu: 5, Vg: 60 }, { L: 6000, hcI: 600, hcJ: 600 });
const K = { name: 'K600', shape: 'RectRC', mat: fc.name, rebarMat: rb.name, b: 600, h: 600, nbB: 4, nbH: 4, dia: 22, cover: 40, tie: 13, sTie: 100, legsX: 4, legsY: 4, confModel: 'Factor K', confK: 1.0 };
M.frameSections.push(K);
const ic = OS.Mat.interaction(M, K, 'z'), P0 = -Math.min(...ic.map(q => q[1])), mn0 = (() => { let best = 0; for (let k = 1; k < ic.length; k++) { const [m0, n0] = ic[k - 1], [m1, n1] = ic[k]; if (n0 * n1 <= 0 && n1 !== n0) best = Math.max(best, Math.abs(m0 + (0 - n0) / (n1 - n0) * (m1 - m0))); } return best; })();
const Ast = OS.rebarBars(K).reduce((a, q) => a + q[2], 0);
const steel = (() => { const s = { shape: 'ISteel', d: 400, bf: 200, tf: 13, tw: 8 }, g = OS.Design.steelGeo(s); return { g, st: OS.Design.steelStrength(g, 250, 200000, 4000) }; })();
const slender = (() => { const s = { shape: 'ISteel', d: 600, bf: 300, tf: 8, tw: 6 }, g = OS.Design.steelGeo(s); return { g, st: OS.Design.steelStrength(g, 345, 200000, 3000) }; })();
const aci0 = OS.Design.aciPM(K, 30, 420, 'z', 0), aci2000 = OS.Design.aciPM(K, 30, 420, 'z', 2000);
console.log(JSON.stringify({ beam, col: { P0, mn0, Ast, aci0, aci2000, bars: OS.rebarBars(K) }, steel: { A: steel.g.A, Zx: steel.g.Zx, Sx: steel.g.Sx, ry: steel.g.ry, J: steel.g.J, rts: steel.g.rts, ...steel.st, cls: steel.st.cls }, slender: { Q: slender.st.Q, phiPc: slender.st.phiPc, phiMx: slender.st.phiMx, cls: slender.st.cls, lamF: slender.g.lamF, lamW: slender.g.lamW } }));
