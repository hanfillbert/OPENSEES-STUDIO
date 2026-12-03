// AISC 358-16 RBS / WUF-W connection check and the automatic steel beam hinge (Lignos & Krawinkler 2011), against hand values.
global.window = globalThis;
for (const f of ['model', 'geom', 'matlib', 'hinge', 'analysis']) require('../src/' + f + '.js');
const OS = globalThis.OS; OS.h = OS.h || (() => null); OS.Dlg = OS.Dlg || {};
require('../src/design.js'); require('../src/sectools.js');
const assert = require('assert'), DS = OS.Design, near = (a, b, t, w) => assert(Math.abs(a - b) <= t, `${w}: ${a} vs ${b}`);
const M = OS.templateModel({ nx: 1, ny: 1, ns: 2, walls: 'none', slab: 'none' }); OS.App = { M };
// WF600x200 (d 600, bf 200, tw 11, tf 17), Fy 250, Fu 410, Ry 1.5; span 8 m, half column depths 400 mm, Vgravity 100 kN
const s = { name: 'WF600x200', shape: 'ISteel', mat: 'BJ41', d: 600, bf: 200, tw: 11, tf: 17, conn: 'RBS', rbsA: 0.625, rbsB: 0.75, rbsC: 0.2 };
const mt = { fy: 250, fu: 410, E: 200000, Ry: 1.5 };
const o = DS.steelConnection(s, mt, 8000, 400, 100);
const hw = 600 - 34, Zx = 200 * 17 * (600 - 17) + 11 * hw * hw / 4, c = 40, Ze = Zx - 2 * c * 17 * (600 - 17);
const Cpr = Math.min(1.2, (250 + 410) / 500), Mpr = Cpr * 1.5 * 250 * Ze / 1e6, Sh = 125 + 450 / 2, Lh = 8000 - 400 - 2 * Sh, Vu = 2 * Mpr * 1e3 / Lh + 100, Mf = Mpr + Vu * Sh / 1e3, Mpe = 1.5 * 250 * Zx / 1e6;
near(o.Ze, Ze, 1e-6, 'Z_RBS'); near(o.Cpr, 1.2, 1e-12, 'Cpr capped at 1.2'); near(o.Mpr, Mpr, 1e-9, 'Mpr'); near(o.Sh, 350, 1e-9, 'Sh');
near(o.Vu, Vu, 1e-9, 'Vu'); near(o.Mf, Mf, 1e-9, 'Mf'); near(o.rM, Mf / Mpe, 1e-12, 'Mf/Mpe');
console.log(`RBS: Zx ${Math.round(Zx)}, Z_RBS ${Math.round(Ze)} mm³, Mpr ${Mpr.toFixed(1)} kNm, Vu ${Vu.toFixed(1)} kN, Mf ${Mf.toFixed(1)} kNm, Mpe ${Mpe.toFixed(1)} → Mf/Mpe ${(Mf / Mpe).toFixed(3)}; flags: ${o.fl.join(', ')}`);
// WUF-W: hinge at the face, Ze = Zx; limits tf ≤ 25 mm, weight ≤ 224 kg/m
const w = DS.steelConnection(Object.assign({}, s, { conn: 'WUF-W' }), mt, 8000, 400, 100);
near(w.Sh, 0, 0, 'Sh WUF-W'); near(w.Mf, w.Mpr, 1e-12, 'Mf = Mpr'); assert(w.rM === null);
assert(DS.steelConnLimits('WUF-W', DS.steelGeo({ shape: 'ISteel', d: 900, bf: 300, tw: 16, tf: 28 }), 243).length === 2);
// automatic steel hinge, other-than-RBS and RBS (d in mm, Fy,e = Ry·Fy in MPa)
M.materials.push({ name: 'BJ41', type: 'Steel', model: 'Steel02', fy: 250, fu: 410, E: 200000, Ry: 1.5 });
const L = 8, Lb = 2, h = OS.SecTools.imkSteel(M, Object.assign({}, s, { conn: 'none' }), { L, Lb, n: 10, thu: 0.2 }), r = OS.SecTools.imkSteel(M, s, { L, Lb, n: 10, thu: 0.2 });
const g = DS.steelGeo(s), htw = hw / 11, bft = 200 / 34, lry = 2000 / g.ry, Ld = 4000 / 600, dd = 600 / 533, ff = 375 / 355;
near(h.info.thp, 0.318 * htw ** -0.55 * bft ** -0.345 * lry ** -0.023 * Ld ** 0.09 * dd ** -0.33 * ff ** -0.13, 1e-12, 'θp other');
near(r.info.thp, 0.19 * htw ** -0.314 * bft ** -0.1 * lry ** -0.185 * Ld ** 0.113 * dd ** -0.76 * ff ** -0.07, 1e-12, 'θp RBS');
near(r.info.thpc, 9.52 * htw ** -0.513 * bft ** -0.863 * lry ** -0.108 * ff ** -0.36, 1e-12, 'θpc RBS');
near(r.mat.Fy_pos, 1.1 * 1.5 * 250 * Ze / 1e6, 0.01, 'My* = 1.1 Mpe(RBS)'); near(h.mat.Fy_pos, 1.1 * 1.5 * 250 * Zx / 1e6, 0.01, 'My* = 1.1 Mpe');
near(r.mat.Lamda_S, r.info.Lam * r.info.thp, 1e-4, 'OpenSees Λ = Λ·θp');
near(r.mat.Ke, 11 * 6 * 200e6 * g.Ix * 1e-12 / 8, 0.1, 'Ke');
// in a model: Behavior = Hinge, automatic → IMKPeakOriented zeroLength on M3 only
const bs = M.frameSections.find(x => x.name === 'WF400x200'); Object.assign(bs, { behavior: 'Hinge', hingeSrc: 'Automatic IMK from this section', conn: 'RBS', mat: 'BJ41', hinL: 6, hinLb: 2 });
M.frames.filter(f => f.kind === 'Beam').forEach(f => { f.sec = 'WF400x200'; });
const A = OS.buildAnalysis(M), hz = A.elements.filter(e => e.role === 'hinge');
assert(hz.length === 2 * M.frames.filter(f => f.kind === 'Beam').length, 'two hinges per beam');
const imk = A.uniax.filter(u => u.type === 'IMKPeakOriented'); assert(imk.length === 1);
assert(hz.every(e => e.mats.filter(t => t === imk[0].tag).length === 1), 'M3 only');
console.log('AISC 358 + steel hinge OK: θp RBS', r.info.thp.toFixed(4), 'θpc', r.info.thpc.toFixed(4), 'Λ', r.info.Lam.toFixed(2), '| other θp', h.info.thp.toFixed(4));
