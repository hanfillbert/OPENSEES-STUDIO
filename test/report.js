// Structural report (I3): hand checks of the SNI 1726 equations used, and a build / docx smoke test on a template model.
global.window = globalThis;
const S = __dirname + '/../src/';
for (const f of ['model', 'xlsx', 'geom', 'matlib', 'hinge', 'analysis']) require(S + f + '.js');
const OS = globalThis.OS; OS.h = () => null; OS.Dlg = {};
for (const f of ['combogen', 'sectools', 'design', 'tables', 'tables2', 'designtables', 'report3d', 'report', 'labtest']) require(S + f + '.js');
const RP = OS.Report; let fail = 0;
const ok = (c, m) => { if (!c) { fail++; console.log('FAIL', m); } else console.log('ok  ', m); };
const near = (a, b, tol, m) => ok(Math.abs(a - b) <= tol, `${m}: ${a} ≈ ${b}`);
// Table 18 / Table 17
near(RP.ctx('RC-SMF')[0], 0.0466, 1e-9, 'Ct RC moment frame'); near(RP.ctx('S-SMF')[1], 0.8, 1e-9, 'x steel moment frame'); near(RP.ctx('S-EBF')[0], 0.0731, 1e-9, 'Ct EBF');
near(RP.Cu(0.5), 1.4, 1e-9, 'Cu SD1 ≥ 0.4'); near(RP.Cu(0.08), 1.7, 1e-9, 'Cu SD1 ≤ 0.1'); near(RP.Cu(0.175), 1.55, 1e-9, 'Cu interpolated SD1 = 0.175');
// static base shear: RC SMF, hn = 7.5 m, SDS 0.8, SD1 0.5, R 8, Ie 1, W 1717.9 kN, T = 0.653 s
// Ta = 0.0466·7.5^0.9 = 0.2857 s; CuTa = 0.400 s; T used 0.400; Cs = min(0.8/8, 0.5/(0.4·8)) = 0.1; V = 171.79 kN
const v = RP.staticV({ SDS: 0.8, SD1: 0.5, TL: 6, R: 8, Ie: 1, W: 1717.9, hn: 7.5, T: 0.653, sys: 'RC-SMF' });
near(v.Ta, 0.2857, 1e-3, 'Ta'); near(v.Tuse, 0.4000, 1e-3, 'T used = CuTa'); near(v.Cs, 0.1, 1e-9, 'Cs'); near(v.V, 171.79, 0.01, 'V');
// Cs minimum governs: SDS 0.3, SD1 0.1, R 8, T = 3 s → Cs0 0.0375, Csmax 0.1/(Tuse·8), CsMin = max(0.044·0.3, 0.01) = 0.0132
const v2 = RP.staticV({ SDS: 0.3, SD1: 0.1, TL: 6, R: 8, Ie: 1, W: 1000, hn: 60, T: 3, sys: 'S-SMF' });
ok(v2.Cs >= 0.0132 - 1e-9, 'Cs ≥ CsMin ' + v2.Cs.toFixed(4));
// P-Δ: θ = Px·(δe/h)/Vx; θmax = 0.5/Cd ≤ 0.25
const th = RP.theta(1667.1, 0.0016, 146.6, 5.5); near(th.theta, 1667.1 * 0.0016 / 146.6, 1e-12, 'θ'); near(th.max, 0.0909, 1e-4, 'θmax = 0.5/Cd');
near(RP.theta(1, 1, 1, 1).max, 0.25, 1e-12, 'θmax cap 0.25');
ok(RP.isNum('12.5') && RP.isNum('-1e-3') && !RP.isNum('K400x400') && !RP.isNum(''), 'number detection for cell alignment');
// smoke test: template model without results, both languages
const m = OS.newEmptyModel();
if (m) for (const lang of ['en', 'id']) {
  const doc = RP.build(m, null, { lang, figures: true, appendix: true });
  ok(doc[0].t === 'cover' && doc.some(b => b.t === 'h1'), `build ${lang} without results`);
  const parts = RP.docxParts(doc), d = parts.find(p => p.name === 'word/document.xml');
  ok(d && /<w:body>/.test(String(d.data)) && parts.some(p => p.name === 'word/styles.xml'), `docx parts ${lang}`);
  ok(/<html/i.test(RP.toHtml(doc)), `html ${lang}`);
} else console.log('skip smoke test (no template maker)');
console.log(fail ? `${fail} FAILED` : 'all report checks passed'); process.exit(fail ? 1 : 0);
