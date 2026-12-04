// C2: FEMA P695 collapse margin from an IDA — counted median, CMR, μT, βTOT and the acceptable ACMR (lognormal)
global.window = globalThis;
for (const f of ['model', 'geom', 'matlib', 'hinge', 'analysis']) require('../src/' + f + '.js');
const OS = globalThis.OS, assert = require('assert'), near = (a, b, t, w) => assert(Math.abs(a - b) <= t, `${w}: ${a} vs ${b}`); OS.h = () => null; OS.Dlg = {};
for (const f of ['tables', 'tables2', 'perf']) require('../src/' + f + '.js');
const PF = OS.Perf;
// acceptable ACMR reproduces P695 Table 7-3 for βTOT = 0.60 (2.16 / 1.66)
near(Math.exp(-PF.zInv(0.10) * 0.6), 2.16, 0.005, 'ACMR10'); near(Math.exp(-PF.zInv(0.20) * 0.6), 1.66, 0.005, 'ACMR20');
// 6 records: collapse at 1.0, 1.2, 1.5, 1.8, 2.0 g and one never collapses → counted median (1.5 + 1.8)/2 = 1.65
const rec = (c) => ({ imRec: 0.3, pts: [0.5, 1.0, 1.2, 1.5, 1.8, 2.0].map(im => [im, im / 50, 0.5, c != null && im >= c, 1]) });
const ida = { T1: 1.0, im: 'Sa', levels: [0.5, 1, 1.2, 1.5, 1.8, 2], records: { a: rec(1.0), b: rec(1.2), c: rec(1.5), d: rec(1.8), e: rec(2.0), f: rec(null) } };
near(PF.countedMedian(PF.collapseIMs(ida)), 1.65, 1e-12, 'ŜCT');
// pushover: elastic to 0.1 m / 1000 kN, peak 1200 kN at 0.3 m, then down to 0.8·Vmax = 960 kN at 0.5 m
const curve = { disp: [0, 0.1, 0.3, 0.4, 0.6], shear: [0, 1000, 1200, 1080, 840] };
const R = { building: { W: 10000 }, cases: { IDA: { ida }, PUSH: { curve } } }, M = { settings: { seismic: { SDS: 0.8, SD1: 0.5 } } };
const q = PF.p695(R, M, { C0: 1.2, SSF: 1.3, qDR: 'B', qTD: 'C', qMDL: 'B' });
near(q.SMT, 1.5 * 0.5 / 1.0, 1e-6, 'SMT = 1.5·SD1/T at T = 1 s'); near(q.CMR, 1.65 / 0.75, 1e-9, 'CMR');
near(q.mu.du, 0.5, 1e-9, 'δu at 0.8 Vmax'); near(q.mu.dy, 1.2 * 0.12 * 9.80665 / (4 * Math.PI ** 2), 1e-12, 'δy,eff'); near(q.ACMR, 1.3 * q.CMR, 1e-12, 'ACMR');
near(q.bRTR, Math.min(0.4, 0.1 + 0.1 * q.mu.mu), 1e-12, 'βRTR'); near(q.bTOT, Math.sqrt(0.4 ** 2 + 0.2 ** 2 + 0.35 ** 2 + 0.2 ** 2), 1e-12, 'βTOT'); assert(q.ok20 && q.ok10);
const t = OS.Tables.list.find(x => x.name === 'FEMA P695 collapse margin (IDA)').build({ R, m: M }); assert(t.rows.length >= 14);
assert(PF.p695(R, { settings: {} }).error, 'SDS needed');
console.log('p695 OK — CMR', q.CMR.toFixed(3), 'μT', q.mu.mu.toFixed(2), 'ACMR', q.ACMR.toFixed(3), 'βTOT', q.bTOT.toFixed(3));
