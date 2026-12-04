// U4: section libraries — Indonesian WF/H list, AISC W / HSS (v16.0 SI), typical RC sizes; the created sections have valid properties.
global.window = globalThis;
for (const f of ['model', 'geom', 'matlib', 'hinge', 'analysis']) require('../src/' + f + '.js');
const OS = globalThis.OS; OS.h = () => null; OS.Dlg = {};
require('../src/aisc_shapes.js'); require('../src/db.js');
const assert = require('assert'), DB = OS.DB, near = (a, b, t, w) => assert(Math.abs(a - b) <= t, `${w}: ${a} vs ${b}`);
assert.strictEqual(DB.profiles.length, 43); assert(DB.profiles.some(p => p.name === 'WF400x200' && p.tf === 13)); assert(DB.profiles.some(p => p.name === 'H300x305' && p.tw === 15));
assert.strictEqual(new Set(DB.profiles.map(p => p.name)).size, 43, 'unique names');
// AISC: counts and spot values (W310X97: d 308, bf 305, tw 9.91, tf 15.4 mm — AISC v16.0)
assert(OS.AISC.W.length > 250 && OS.AISC.HSSR.length > 400 && OS.AISC.HSSC.length > 100);
const w = OS.AISC.W.find(r => r[0] === 'W310X97'); assert(w, 'W310X97'); near(w[1], 307, 1, 'd'); near(w[2], 305, 1, 'bf');
// section made from it: area from the plate dimensions within 6 % of the AISC A (fillets not modelled)
const s = DB.makeAisc('W', w, 'BJ41'), p = OS.secProps(s); near(p.A * 1e6, w[5], 0.06 * w[5], 'A W310X97');
const hs = OS.AISC.HSSR[100], sb = DB.makeAisc('HSSR', hs, 'BJ41'), pb = OS.secProps(sb); near(pb.A * 1e6, hs[4], 0.08 * hs[4], 'A ' + hs[0]);
const hc = OS.AISC.HSSC[50], sc = DB.makeAisc('HSSC', hc, 'BJ41'), pc = OS.secProps(sc); near(pc.A * 1e6, hc[3], 0.03 * hc[3], 'A ' + hc[0]);
// RC typical: columns ρ 1–2.5 %, beams > 0.4 % per face; usable in an analysis model
const rc = DB.rcTypical(); assert(rc.filter(x => x.kind === 'Column').every(x => x.rho >= 1 && x.rho <= 2.5), 'column ρ'); assert(rc.filter(x => x.kind === 'Beam').every(x => x.rho > 0.4 && x.rho < 1.5), 'beam ρ');
const M = OS.templateModel({ nx: 1, ny: 1, ns: 1, walls: 'none' }); const k6 = Object.assign({}, rc.find(x => x.name === 'K600x600'), { mat: 'fc30', rebarMat: 'BJTS420' }); delete k6.kind; delete k6.rho;
M.frameSections.push(k6); M.frames.filter(f => f.kind === 'Column').forEach(f => { f.sec = 'K600x600'; }); const a = OS.buildAnalysis(M); assert(!a.warnings.some(x => /K600x600/.test(x)), 'builds');
console.log(`section library: ${DB.profiles.length} WF/H, ${OS.AISC.W.length} W, ${OS.AISC.HSSR.length} HSS rect, ${OS.AISC.HSSC.length} HSS round, ${rc.length} RC — OK`);
