// D10: consultant-style report — cover with document number / revision, document control (revision history, approval block),
// executive summary with key data and the code-check table, Word header with document number
global.window = globalThis;
const S = __dirname + '/../src/';
for (const f of ['model', 'xlsx', 'geom', 'matlib', 'hinge', 'analysis']) require(S + f + '.js');
const OS = globalThis.OS; OS.h = () => null; OS.Dlg = {};
for (const f of ['combogen', 'sectools', 'design', 'tables', 'tables2', 'designtables', 'report3d', 'report']) require(S + f + '.js');
const assert = require('assert');
const m = OS.templateModel({ nx: 2, ny: 2, ns: 3 }); m.info = { project: 'Gedung Uji', client: 'PT Contoh', engineer: 'A. Perencana' };
m.settings.seismic = { system: 'RC-SMF', R: 8, Omega0: 3, Cd: 5.5, Ie: 1, rho: 1, SDS: 0.8, SD1: 0.5 };
OS.App = { M: m, undo: [] };
// stub results with modal participation and a mass shortfall in Y, to see both OK and NOT OK in the check table
const R = { meta: { name: 'x', opensees: '3.7', runtime: 1 }, building: { W: 12000, H: 11 }, model: { stories: [], nodes: [], frames: [], hinges: [] },
  cases: { MODAL: { caseType: 'Modal', ok: true, modes: [{ mode: 1, T: 0.9, f: 1.11, Ux: 0.8, Uy: 0, Uz: 0, SumUx: 0.95, SumUy: 0.85 }] } }, combos: {} };
const doc = OS.Report.build(m, R, { lang: 'id', figures: false, docNo: 'STR-001', rev: 'B', revisions: 'A; 2026-11-20; Untuk diperiksa | B; 2026-12-04; Revisi komentar', preparedBy: 'A. Perencana', checkedBy: 'B. Pemeriksa', approvedBy: 'C. Direktur' });
const cov = doc.find(b => b.t === 'cover'); assert.strictEqual(cov.docNo, 'STR-001'); assert(cov.rows.some(r => r[0] === 'Revisi' && r[1] === 'B'));
const iCtl = doc.findIndex(b => b.t === 'h1' && b.text === 'Pengendalian dokumen'), iToc = doc.findIndex(b => b.t === 'toc'), iEx = doc.findIndex(b => b.t === 'h1' && b.text === 'Ringkasan eksekutif');
assert(iCtl > 0 && iCtl < iToc && iToc < iEx, `order ${iCtl} ${iToc} ${iEx}`);
const firstNumbered = doc.findIndex(b => b.t === 'h1' && /^1\./.test(b.text)); assert(iEx < firstNumbered, 'summary before chapter 1');
const tabs = doc.filter(b => b.t === 'table'), rh = tabs.find(t => /Riwayat revisi/.test(t.caption)), ap = tabs.find(t => /Persetujuan/.test(t.caption)), ck = tabs.find(t => /Ringkasan pemeriksaan/.test(t.caption));
assert.strictEqual(rh.rows.length, 2); assert.strictEqual(rh.rows[1][2], 'Revisi komentar');
assert.deepStrictEqual(ap.rows.map(r => r[1]), ['A. Perencana', 'B. Pemeriksa', 'C. Direktur']);
assert(ck && ck.rows.some(r => /X/.test(r[0]) && r[3] === 'MEMENUHI') && ck.rows.some(r => /Y/.test(r[0]) && r[3] === 'TIDAK MEMENUHI'), JSON.stringify(ck && ck.rows));
const parts = OS.Report.docxParts(doc), hdr = parts.find(p => p.name === 'word/header1.xml');
assert(hdr && /STR-001/.test(hdr.data) && /Rev\. B/.test(hdr.data)); assert(/rHdr/.test(parts.find(p => p.name === 'word/_rels/document.xml.rels').data));
assert(/header1\.xml/.test(parts.find(p => p.name === '[Content_Types].xml').data));
const html = OS.Report.toHtml(doc); assert(/Ringkasan eksekutif/.test(html) && /STR-001/.test(html));
// without document control: no control page, summary still there
const d2 = OS.Report.build(m, R, { lang: 'en', figures: false, docControl: false }); assert(!d2.some(b => b.text === 'Document control') && d2.some(b => b.text === 'Executive summary'));
console.log('consultreport OK —', ck.rows.map(r => r.join(' | ')).join(' ; '));
