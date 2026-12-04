/* OpenSees Studio — structural report (roadmap I3 / G7): consultant-style analysis and design report from the model and the
   loaded results, in English or Bahasa Indonesia, saved as Word (.docx, Office Open XML written here, no library) or as a
   printable HTML page (Print › Save as PDF).
   Contents: project and codes, materials, model, loads, seismic design data and spectrum, load combinations, modal results,
   static vs. response-spectrum base shear (SNI 1726:2019 §7.8 / §7.9.1.4), story forces, drift (§7.8.6, §7.12.1),
   P-Δ stability (§7.8.7), irregularities (Table 13), design summaries (ACI 318-19 / AISC 360-16 / 341-16 / 358-16),
   nonlinear results, conclusions. Units: kN, m, s (materials MPa, sections mm). */
(function (G) {
  const OS = G.OS;
  const RP = OS.Report = {};
  const fx = (v, d = 3) => (v == null || v === '' || !isFinite(v)) ? (v ?? '') : +(+v).toFixed(d);
  const pr = v => typeof v === 'number' ? (Number.isInteger(v) ? String(v) : String(+v.toPrecision(5))) : String(v ?? '');

  // ---------- texts (EN / ID) ----------
  const TX = {
    en: { title: 'STRUCTURAL ANALYSIS AND DESIGN REPORT', project: 'Project', location: 'Location', client: 'Client', engineer: 'Engineer', company: 'Company', date: 'Date', model: 'Model', contents: 'Contents',
      s1: 'Introduction', s11: 'Project description', s12: 'Codes and standards', s13: 'Software and method of analysis', s14: 'Units and sign conventions',
      s2: 'Materials', s3: 'Structural model', s31: 'Geometry', s32: 'Member sections', s33: 'Modelling assumptions',
      s4: 'Loads', s41: 'Load patterns and gravity loads', s42: 'Seismic design data', s43: 'Design response spectrum', s44: 'Mass source', s45: 'Load cases', s46: 'Load combinations',
      s5: 'Analysis results', s51: 'Modal analysis', s52: 'Seismic base shear: static and dynamic', s53: 'Story forces', s54: 'Story drift', s55: 'P-Δ stability', s56: 'Structural irregularities', s57: 'Deformed shapes and member force diagrams',
      s6: 'Member design', s61: 'Design criteria', s62: 'Concrete beams', s63: 'Concrete columns', s64: 'Beam–column joints', s65: 'Steel members', s66: 'Steel moment connections',
      s7: 'Nonlinear analysis', s8: 'Conclusions', docCtl: 'Document control', exec: 'Executive summary', docNo: 'Document no.', rev: 'Revision', status: 'Status', revHist: 'Revision history', approval: 'Approval', role: 'Role', nameT: 'Name', sign: 'Signature', dateT: 'Date', prep: 'Prepared by', chkd: 'Checked by', appr: 'Approved by', keyData: 'Key data', checks: 'Code checks summary', item: 'Item', ref: 'Reference', value: 'Value', result: 'Result', app: 'Appendix: design tables', fullApp: 'Key columns only; the full table is in the appendix.', fig: 'Figure', tab: 'Table',
      intro: (p) => `This report presents the structural analysis and member design of ${p.name}. The building has ${p.ns} stories above the base with a height of ${p.H} m. The structural system is ${p.sys}.`,
      soft: (v) => `The analysis was carried out with OpenSees ${v} (Open System for Earthquake Engineering Simulation) through OpenSees Studio, which builds the model, runs the analysis and evaluates the results. Linear static, modal and response-spectrum analyses use the elastic model; nonlinear analyses, if any, use the nonlinear member models shown in Section 3.`,
      units: 'Units: force kN, length m, time s, mass t; material stresses MPa; section dimensions mm. Global axes X, Y horizontal and Z vertical upward. Member forces in local axes: 1 along the member from end I to end J, 2 and 3 the section axes; axial force P positive in tension.',
      noR: 'No analysis results are loaded: only the model data is reported.', none: 'None in this model.',
      checkBy: 'This report is generated from the model and the analysis results. The engineer of record must check the input, the assumptions and the results against the applicable codes before use.',
      modalOk: (d, v) => `Cumulative mass participation in direction ${d}: ${v} %` + (v >= 100 - 1e-6 ? ' (≥ 100 %, SNI 1726 §7.9.1.1).' : v >= 90 ? ' (≥ 90 %: allowed by SNI 1726 §7.9.1.1 only with the conditions of that clause; otherwise add modes).' : ' — less than 90 %: add modes (SNI 1726 §7.9.1.1).'),
      scaleTxt: 'SNI 1726:2019 §7.9.1.4.1: when the response-spectrum base shear Vt is less than 100 % of the equivalent static base shear V, the response-spectrum forces (and drifts, §7.9.1.4.2 for drifts when Cs from Eq. 7.8-6 governs) are multiplied by V/Vt.',
    },
    id: { title: 'LAPORAN ANALISIS DAN DESAIN STRUKTUR', project: 'Proyek', location: 'Lokasi', client: 'Pemilik', engineer: 'Perencana', company: 'Perusahaan', date: 'Tanggal', model: 'Model', contents: 'Daftar Isi',
      s1: 'Pendahuluan', s11: 'Deskripsi proyek', s12: 'Peraturan dan standar', s13: 'Perangkat lunak dan metode analisis', s14: 'Satuan dan konvensi tanda',
      s2: 'Material', s3: 'Model struktur', s31: 'Geometri', s32: 'Penampang elemen', s33: 'Asumsi pemodelan',
      s4: 'Pembebanan', s41: 'Pola beban dan beban gravitasi', s42: 'Data desain seismik', s43: 'Spektrum respons desain', s44: 'Sumber massa', s45: 'Load case', s46: 'Kombinasi pembebanan',
      s5: 'Hasil analisis', s51: 'Analisis modal', s52: 'Gaya geser dasar seismik: statik dan dinamik', s53: 'Gaya lantai', s54: 'Simpangan antar lantai', s55: 'Stabilitas P-Δ', s56: 'Ketidakberaturan struktur', s57: 'Bentuk deformasi dan diagram gaya elemen',
      s6: 'Desain elemen', s61: 'Kriteria desain', s62: 'Balok beton', s63: 'Kolom beton', s64: 'Joint balok–kolom', s65: 'Elemen baja', s66: 'Sambungan momen baja',
      s7: 'Analisis nonlinear', s8: 'Kesimpulan', docCtl: 'Pengendalian dokumen', exec: 'Ringkasan eksekutif', docNo: 'No. dokumen', rev: 'Revisi', status: 'Status', revHist: 'Riwayat revisi', approval: 'Persetujuan', role: 'Peran', nameT: 'Nama', sign: 'Tanda tangan', dateT: 'Tanggal', prep: 'Disusun oleh', chkd: 'Diperiksa oleh', appr: 'Disetujui oleh', keyData: 'Data utama', checks: 'Ringkasan pemeriksaan peraturan', item: 'Butir', ref: 'Acuan', value: 'Nilai', result: 'Hasil', app: 'Lampiran: tabel desain', fullApp: 'Hanya kolom utama; tabel lengkap ada di lampiran.', fig: 'Gambar', tab: 'Tabel',
      intro: (p) => `Laporan ini menyajikan analisis struktur dan desain elemen ${p.name}. Bangunan terdiri dari ${p.ns} lantai di atas dasar dengan tinggi ${p.H} m. Sistem struktur: ${p.sys}.`,
      soft: (v) => `Analisis dilakukan dengan OpenSees ${v} (Open System for Earthquake Engineering Simulation) melalui OpenSees Studio, yang menyusun model, menjalankan analisis dan mengolah hasilnya. Analisis statik linear, modal dan spektrum respons memakai model elastik; analisis nonlinear (jika ada) memakai model elemen nonlinear pada Bab 3.`,
      units: 'Satuan: gaya kN, panjang m, waktu s, massa t; tegangan material MPa; dimensi penampang mm. Sumbu global X, Y horizontal dan Z vertikal ke atas. Gaya elemen dalam sumbu lokal: 1 sepanjang elemen dari ujung I ke J, 2 dan 3 sumbu penampang; gaya aksial P positif tarik.',
      noR: 'Hasil analisis belum dimuat: laporan hanya berisi data model.', none: 'Tidak ada pada model ini.',
      checkBy: 'Laporan ini dihasilkan dari model dan hasil analisis. Perencana yang bertanggung jawab wajib memeriksa input, asumsi dan hasil terhadap peraturan yang berlaku sebelum digunakan.',
      modalOk: (d, v) => `Partisipasi massa kumulatif arah ${d}: ${v} %` + (v >= 100 - 1e-6 ? ' (≥ 100 %, SNI 1726 §7.9.1.1).' : v >= 90 ? ' (≥ 90 %: hanya diizinkan SNI 1726 §7.9.1.1 dengan syarat pada pasal tersebut; bila tidak, tambah jumlah mode).' : ' — kurang dari 90 %: tambah jumlah mode (SNI 1726 §7.9.1.1).'),
      scaleTxt: 'SNI 1726:2019 §7.9.1.4.1: bila gaya geser dasar spektrum respons Vt kurang dari 100 % gaya geser dasar statik ekuivalen V, gaya hasil spektrum respons (dan simpangan, §7.9.1.4.2 bila Cs dari Pers. 7.8-6 menentukan) dikalikan V/Vt.',
    },
  };

  // ---------- SNI 1726:2019 / ASCE 7-16 equivalent static base shear ----------
  // Ct, x: Table 18 (= ASCE 7-16 Table 12.8-2); Cu: Table 17 (= Table 12.8-1), linear between the tabulated SD1
  RP.ctx = (sysKey) => /^RC-(SMF|IMF|OMF)$/.test(sysKey) ? [0.0466, 0.9] : /^S-(SMF|IMF|OMF)$/.test(sysKey) ? [0.0724, 0.8] : /^S-(EBF|BRBF)$/.test(sysKey) ? [0.0731, 0.75] : [0.0488, 0.75];
  RP.Cu = (SD1) => { const t = [[0.1, 1.7], [0.15, 1.6], [0.2, 1.5], [0.3, 1.4], [0.4, 1.4]]; if (SD1 <= 0.1) return 1.7; if (SD1 >= 0.4) return 1.4;
    for (let i = 1; i < t.length; i++) if (SD1 <= t[i][0]) return t[i - 1][1] + (t[i][1] - t[i - 1][1]) * (SD1 - t[i - 1][0]) / (t[i][0] - t[i - 1][0]); return 1.4; };
  // o: { SDS, SD1, TL, R, Ie, W (kN), hn (m), T (computed period of the direction, s), sys } → { Ta, CuTa, Tuse, Cs, CsMax, CsMin, V }
  RP.staticV = (o) => {
    const [Ct, x] = RP.ctx(o.sys || ''), Ta = Ct * Math.pow(o.hn, x), CuTa = RP.Cu(o.SD1) * Ta, Tuse = o.T > 0 ? Math.min(o.T, CuTa) : Ta, RI = o.R / o.Ie;
    const Cs0 = o.SDS / RI, CsMax = Tuse <= (o.TL || 6) ? o.SD1 / (Tuse * RI) : o.SD1 * o.TL / (Tuse * Tuse * RI), CsMin = Math.max(0.044 * o.SDS * o.Ie, 0.01);
    const Cs = Math.max(Math.min(Cs0, CsMax), CsMin);
    return { Ct, x, Ta, Cu: RP.Cu(o.SD1), CuTa, Tuse, Cs0, CsMax, CsMin, Cs, V: Cs * o.W };
  };
  // P-Δ stability coefficient §7.8.7: θ = Px·Δ·Ie/(Vx·hsx·Cd) with Δ = Cd·δe/Ie the design drift → θ = Px·(δe/hsx)/Vx; θmax = 0.5/(β·Cd) ≤ 0.25 (β = 1)
  RP.isNum = v => /^[-+]?(\d[\d,]*\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(String(v ?? '').trim());
  RP.theta = (Px, driftE, Vx, Cd) => ({ theta: Vx > 0 ? Px * driftE / Vx : 0, max: Math.min(0.25, 0.5 / (Cd || 1)) });

  // ---------- small charts (PNG data URL; browser only) ----------
  RP.chart = (series, o) => {
    if (typeof document === 'undefined') return null;
    const W = o.w || 900, H = o.h || 520, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d'); if (!g) return null;
    const pad = { l: 78, r: 24, t: 34, b: 62 }, all = series.flatMap(s => s.x.map((x, i) => [x, s.y[i]])).filter(p => isFinite(p[0]) && isFinite(p[1]));
    if (!all.length) return null;
    let x0 = Math.min(0, ...all.map(p => p[0])), x1 = Math.max(...all.map(p => p[0])), y0 = Math.min(0, ...all.map(p => p[1])), y1 = Math.max(...all.map(p => p[1]));
    if (x1 <= x0) x1 = x0 + 1; if (y1 <= y0) y1 = y0 + 1; y1 *= 1.05; x1 = x0 + (x1 - x0) * 1.04;
    const X = v => pad.l + (v - x0) / (x1 - x0) * (W - pad.l - pad.r), Y = v => H - pad.b - (v - y0) / (y1 - y0) * (H - pad.t - pad.b);
    g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.strokeStyle = '#d0d5dc'; g.lineWidth = 1; g.font = '15px Arial'; g.fillStyle = '#333';
    const tick = (a, b) => { const st = Math.pow(10, Math.floor(Math.log10((b - a) / 5))), m = [1, 2, 5, 10].find(k => (b - a) / (st * k) <= 7) * st, out = []; for (let v = Math.ceil(a / m) * m; v <= b + 1e-9; v += m) out.push(+v.toPrecision(6)); return out; };
    tick(x0, x1).forEach(v => { g.beginPath(); g.moveTo(X(v), pad.t); g.lineTo(X(v), H - pad.b); g.stroke(); g.textAlign = 'center'; g.fillText(String(v), X(v), H - pad.b + 20); });
    tick(y0, y1).forEach(v => { g.beginPath(); g.moveTo(pad.l, Y(v)); g.lineTo(W - pad.r, Y(v)); g.stroke(); g.textAlign = 'right'; g.fillText(String(v), pad.l - 6, Y(v) + 5); });
    g.strokeStyle = '#333'; g.strokeRect(pad.l, pad.t, W - pad.l - pad.r, H - pad.t - pad.b);
    g.textAlign = 'center'; g.font = '16px Arial'; g.fillText(o.xl || '', (pad.l + W - pad.r) / 2, H - 16);
    g.save(); g.translate(20, (pad.t + H - pad.b) / 2); g.rotate(-Math.PI / 2); g.fillText(o.yl || '', 0, 0); g.restore();
    const col = ['#1663c7', '#d9480f', '#2b8a3e', '#7048e8', '#c2255c', '#495057'];
    series.forEach((s, k) => { g.strokeStyle = s.color || col[k % col.length]; g.lineWidth = s.width || 2.5; g.setLineDash(s.dash || []); g.beginPath();
      s.x.forEach((x, i) => { const px = X(x), py = Y(s.y[i]); i ? g.lineTo(px, py) : g.moveTo(px, py); }); g.stroke(); g.setLineDash([]);
      if (s.name) { g.fillStyle = s.color || col[k % col.length]; g.textAlign = 'left'; g.font = '15px Arial'; g.fillRect(pad.l + 12, pad.t + 10 + 20 * k, 18, 4); g.fillStyle = '#222'; g.fillText(s.name, pad.l + 36, pad.t + 16 + 20 * k); } });
    try { return cv.toDataURL('image/png'); } catch (e) { return null; }
  };

  // ---------- report content: a list of blocks ----------
  // { t: 'h1' | 'h2' | 'p' | 'note' | 'table' | 'img' | 'break' | 'cover' | 'toc', ... }
  RP.build = (m, R, opt) => {
    opt = Object.assign({ lang: 'en', figures: true, appendix: false, maxRows: 40 }, opt);
    const L = TX[opt.lang] || TX.en, T = OS.Tables, DS = OS.Design, out = [], info = m.info || {}, seis = (m.settings || {}).seismic || null;
    const sy = seis && OS.ComboGen ? OS.ComboGen.system(seis.system) : null, sysName = sy ? `${sy[1]} — ${sy[2]}` : (opt.lang === 'id' ? 'belum ditetapkan' : 'not set');
    let nTab = 0, nFig = 0;
    const h1 = (n, t) => out.push({ t: 'h1', text: `${n}. ${t}` }), h2 = (n, t) => out.push({ t: 'h2', text: `${n} ${t}` }), p = (text) => out.push({ t: 'p', text }), note = (text) => text && out.push({ t: 'note', text });
    const table = (title, head, rows, nt) => { if (!head || !head.length) return; nTab++; out.push({ t: 'table', caption: `${L.tab} ${nTab}. ${title}`, head, rows: rows.map(r => r.map(pr)) }); note(nt); };
    const fig = (title, src) => { if (!src || !opt.figures) return; nFig++; out.push({ t: 'img', src, caption: `${L.fig} ${nFig}. ${title}` }); };
    const r5 = x => (typeof x === 'number' && isFinite(x)) ? +x.toPrecision(5) : x;
    // interactive chart in the HTML report, PNG in Word
    const chart = (title, series, o) => { if (!opt.figures || !series.length) return; nFig++; const sr = series.map(q => Object.assign({}, q, { x: q.x.map(r5), y: q.y.map(r5) }));
      out.push({ t: 'chart', caption: `${L.fig} ${nFig}. ${title}`, series: sr, xl: o.xl, yl: o.yl, xs: o.xs || o.xl, ys: o.ys || o.yl, png: RP.chart(series, o) }); };
    // interactive 3D figure in the HTML report; Word gets PNG panels (groups of view indices)
    const V3 = OS.Report3D, S3 = R && V3 ? V3.scene(R) : null; if (S3 && opt.figures) out.push({ t: 'scene', S: S3 });
    const v3d = (title, views, o = {}) => { if (!opt.figures || !S3 || !views.length) return; nFig++; const cap = `${L.fig} ${nFig}. ${title}`;
      const groups = o.groups || [views.map((v, i) => i)], pngs = groups.map((g, gi) => ({ src: o.png && gi === 0 ? o.png : V3.png(S3, g.map(i => views[i]).filter(Boolean), { cols: o.cols || Math.min(3, g.length) }), caption: cap + (groups.length > 1 ? ` (${gi + 1}/${groups.length})` : '') })).filter(q => q.src);
      out.push({ t: 'v3d', caption: cap, views, anim: !!o.anim, scale: !!o.scale, pngs }); };
    const chunk = (n, k) => { const g = []; for (let i = 0; i < n; i += k) g.push([...Array(Math.min(k, n - i)).keys()].map(j => i + j)); return g; };
    const tb = (name, ctx) => { const t = T && T.list.find(x => x.name === name); if (!t) return { head: [], rows: [] }; try { return t.build(Object.assign({ m, R, sd: 'max' }, ctx || {})) || { head: [], rows: [] }; } catch (e) { return { head: [], rows: [], note: e.message }; } };
    const tbl = (title, name, ctx, max) => { const o = tb(name, ctx); if (!o.rows || !o.rows.length) return o; const rows = max && o.rows.length > max ? o.rows.slice(0, max) : o.rows;
      table(title + (rows.length < o.rows.length ? ` (${rows.length} of ${o.rows.length})` : ''), o.head, rows, o.note); return o; };
    const ns = m.stories.length - 1, H = m.stories.length ? m.stories[m.stories.length - 1].elev - m.stories[0].elev : 0;

    out.push({ t: 'cover', lang: opt.lang, title: L.title, name: info.project || m.name || 'Model', rows: [[L.project, info.project || m.name || ''], [L.location, info.location || ''], [L.client, info.client || ''], [L.engineer, info.engineer || ''], [L.company, info.company || ''], [L.model, m.name || ''], [L.date, new Date().toISOString().slice(0, 10)], [L.docNo, opt.docNo || ''], [L.rev, opt.rev || '']], docNo: opt.docNo || '', rev: opt.rev || '' });
    // D10 consultant-style front matter: document control (revision history, approval block) and an executive summary filled at the end
    if (opt.docControl !== false) { out.push({ t: 'h1', text: L.docCtl });
      const revs = String(opt.revisions || '').split(/\n|\|/).map(r => r.split(';').map(x => x.trim())).filter(r => r[0]);
      if (!revs.length) revs.push([opt.rev || '0', new Date().toISOString().slice(0, 10), opt.status || (opt.lang === 'id' ? 'Untuk diperiksa' : 'For review')]);
      table(L.revHist, [L.rev, L.dateT, opt.lang === 'id' ? 'Keterangan' : 'Description'], revs.map(r => [r[0], r[1] || '', r[2] || '']));
      table(L.approval, [L.role, L.nameT, L.sign, L.dateT], [[L.prep, opt.preparedBy || info.engineer || '', '', ''], [L.chkd, opt.checkedBy || '', '', ''], [L.appr, opt.approvedBy || '', '', '']]);
      out.push({ t: 'break' }); }
    out.push({ t: 'toc', title: L.contents });
    const execAt = out.length, chk = [], ok_ = opt.lang === 'id' ? 'MEMENUHI' : 'OK', ng_ = opt.lang === 'id' ? 'TIDAK MEMENUHI' : 'NOT OK';
    // 1 introduction
    h1(1, L.s1); h2('1.1', L.s11); p(L.intro({ name: info.project || m.name || 'the building', ns, H: fx(H, 2), sys: sysName }));
    if (info.notes) p(info.notes);
    h2('1.2', L.s12);
    table(L.s12, ['Code', 'Title / use'], [['SNI 1726:2019 (≈ ASCE 7-16)', opt.lang === 'id' ? 'Tata cara perencanaan ketahanan gempa untuk struktur bangunan gedung dan nongedung' : 'Seismic design of buildings and other structures'],
      ['SNI 1727:2020', opt.lang === 'id' ? 'Beban desain minimum' : 'Minimum design loads'], ['SNI 2847:2019 = ACI 318-19', opt.lang === 'id' ? 'Persyaratan beton struktural' : 'Structural concrete'],
      ['SNI 1729:2020 = AISC 360-16', opt.lang === 'id' ? 'Spesifikasi bangunan gedung baja struktural' : 'Structural steel buildings'], ['SNI 7860:2020 = AISC 341-16', opt.lang === 'id' ? 'Ketentuan seismik bangunan gedung baja' : 'Seismic provisions for structural steel buildings'],
      ['SNI 7972:2020 = AISC 358-16', opt.lang === 'id' ? 'Sambungan terprakualifikasi' : 'Prequalified moment connections']]);
    h2('1.3', L.s13); p(L.soft(R && R.meta ? R.meta.opensees : '3.x'));
    h2('1.4', L.s14); p(L.units);
    if (!R) note(L.noR);
    // 2 materials
    h1(2, L.s2);
    tbl(opt.lang === 'id' ? 'Material beton' : 'Concrete', 'Material properties: concrete data');
    tbl(opt.lang === 'id' ? 'Material baja struktural' : 'Structural steel', 'Material properties: structural steel data');
    tbl(opt.lang === 'id' ? 'Baja tulangan' : 'Reinforcing steel', 'Material properties: rebar data');
    // 3 model
    h1(3, L.s3); h2('3.1', L.s31);
    tbl(opt.lang === 'id' ? 'Data lantai' : 'Story data', 'Story data'); tbl(opt.lang === 'id' ? 'Grid' : 'Grid lines', 'Grid lines');
    { let src = null; if (opt.figures && OS.App && OS.App.viewer && OS.App.viewer.cv) { try { OS.App.viewer.draw && OS.App.viewer.draw(); src = OS.App.viewer.cv.toDataURL('image/png'); } catch (e) { src = null; } }
      const ttl = opt.lang === 'id' ? 'Model struktur' : 'Structural model';
      if (S3) v3d(ttl, [{ label: ttl, title: ttl, sub: `${S3.F.length} frame elements · ${S3.A.length} shells · ${Object.keys(S3.N).length} joints`, legend: [['#b02a4a', 'column'], ['#2a5db0', 'beam'], ['#2b8a3e', 'brace']] }], { png: src }); else fig(ttl, src); }
    h2('3.2', L.s32);
    tbl(opt.lang === 'id' ? 'Penampang frame' : 'Frame sections', 'Frame sections'); tbl(opt.lang === 'id' ? 'Tulangan balok' : 'Beam reinforcement', 'Frame sections: concrete beam reinforcing');
    tbl(opt.lang === 'id' ? 'Tulangan kolom' : 'Column reinforcement', 'Frame sections: concrete column reinforcing'); tbl(opt.lang === 'id' ? 'Penampang shell' : 'Shell sections', 'Shell sections (slab / wall)');
    h2('3.3', L.s33);
    const st = m.settings || {}, nDia = Object.values(m.diaphragms || {}).filter(Boolean).length;
    table(L.s33, ['Item', 'Value'], [[opt.lang === 'id' ? 'Diafragma kaku' : 'Rigid diaphragms', `${nDia} / ${ns}`], ['P-Δ', st.pdelta ? 'yes (geomTransf PDelta)' : 'no'], [opt.lang === 'id' ? 'Faktor zona kaku' : 'Rigid-zone factor', st.rigidZone || 0],
      [opt.lang === 'id' ? 'Tumpuan' : 'Supports', `${m.nodes.filter(n => (n.restraint || []).some(Boolean)).length} joints`], [opt.lang === 'id' ? 'Jumlah joint / frame / area' : 'Joints / frames / areas', `${m.nodes.length} / ${m.frames.length} / ${m.areas.length}`]]);
    tbl(opt.lang === 'id' ? 'Modifikasi kekakuan penampang' : 'Section stiffness modifiers', 'Frame assignments: property modifiers');
    // 4 loads
    h1(4, L.s4); h2('4.1', L.s41); tbl(opt.lang === 'id' ? 'Pola beban' : 'Load patterns', 'Load patterns');
    const areaQ = {}; (m.loads.area || []).forEach(l => { const k = l.pat + '|' + l.q; areaQ[k] = (areaQ[k] || 0) + 1; });
    if (Object.keys(areaQ).length) table(opt.lang === 'id' ? 'Beban merata pelat' : 'Uniform area loads', ['Pattern', 'q (kN/m²)', 'Areas'], Object.entries(areaQ).map(([k, n]) => [...k.split('|').map((v, i) => i ? +v : v), n]));
    const frQ = {}; (m.loads.frame || []).forEach(l => { const k = l.pat + '|' + l.dir + '|' + l.w; frQ[k] = (frQ[k] || 0) + 1; });
    if (Object.keys(frQ).length) table(opt.lang === 'id' ? 'Beban garis pada frame' : 'Frame line loads', ['Pattern', 'Direction', 'w (kN/m)', 'Frames'], Object.entries(frQ).map(([k, n]) => [...k.split('|').map((v, i) => i === 2 ? +v : v), n]));
    h2('4.2', L.s42);
    if (seis) tbl(L.s42, 'Seismic design data (SNI 1726 / ASCE 7-16)'); else p(opt.lang === 'id' ? 'Data desain seismik belum ditetapkan (Define › Seismic Design Data).' : 'Seismic design data not set (Define › Seismic Design Data).');
    h2('4.3', L.s43); tbl(L.s43, 'Functions: response spectrum');
    const rsF = (m.functions || []).find(f => f.type === 'RS');
    if (rsF) { const sp = rsF.T && rsF.T.length ? rsF : OS.sniSpectrum(rsF.SDS || 0.8, rsF.SD1 || 0.5, rsF.TL || 6); chart(`${opt.lang === 'id' ? 'Spektrum respons desain' : 'Design response spectrum'} ${rsF.name}`, [{ name: rsF.name, x: sp.T, y: sp.Sa }], { xl: 'T (s)', yl: 'Sa (g)' }); }
    h2('4.4', L.s44); tbl(L.s44, 'Mass source'); tbl(opt.lang === 'id' ? 'Massa per lantai' : 'Mass by story', 'Mass summary by story');
    h2('4.5', L.s45); tbl(L.s45, 'Load cases');
    h2('4.6', L.s46); tbl(L.s46, 'Load combinations', {}, 80);
    const concl = [];
    // 5 results
    if (R) {
      h1(5, L.s5); h2('5.1', L.s51);
      const mc = Object.entries(R.cases).find(([, c]) => c.modes);
      if (mc) { const ms = mc[1].modes; table(opt.lang === 'id' ? 'Periode dan partisipasi massa' : 'Periods and mass participation', ['Mode', 'T (s)', 'f (Hz)', 'Ux', 'Uy', 'Uz', 'ΣUx', 'ΣUy'], ms.slice(0, 30).map(x => [x.mode, x.T, x.f, x.Ux, x.Uy, x.Uz, x.SumUx, x.SumUy]));
        const last = ms[ms.length - 1] || {}; ['X', 'Y'].forEach(d => { const v = +(100 * (last['Sum' + 'U' + d.toLowerCase()] || 0)).toFixed(1); p(L.modalOk(d, v)); chk.push([`${opt.lang === 'id' ? 'Partisipasi massa ragam' : 'Modal mass participation'} ${d}`, 'SNI 1726 §7.9.1.1', `${v} % (≥ 90 %)`, v >= 90 ? ok_ : ng_]); if (v < 90) concl.push(`${opt.lang === 'id' ? 'Partisipasi massa arah' : 'Mass participation'} ${d} ${v} % < 90 %.`); }); }
      if (mc && S3) { const ms = mc[1].modes.filter(x => x.shape).slice(0, opt.nModes || 12), pc = x => fx(100 * (x || 0), 1);
        const views = ms.map(x => { const d = V3.dmap(x.shape); return { label: `Mode ${x.mode}`, title: `Mode ${x.mode} — T = ${fx(x.T, 4)} s`, sub: `f = ${fx(x.f, 3)} Hz · Ux ${pc(x.Ux)} % · Uy ${pc(x.Uy)} %`, d, sc: V3.autoScale(S3, d), uName: 'φ (normalised)', uLabel: '|φ| (normalised)' }; });
        v3d(opt.lang === 'id' ? 'Bentuk ragam (mode shape)' : 'Mode shapes', views, { anim: true, scale: true, groups: chunk(views.length, 6), cols: 3 });
        const ms2 = mc[1].modes; chart(opt.lang === 'id' ? 'Partisipasi massa kumulatif' : 'Cumulative modal mass participation', [{ name: 'ΣUx', x: ms2.map(x => x.mode), y: ms2.map(x => 100 * (x.SumUx || 0)), mark: true }, { name: 'ΣUy', x: ms2.map(x => x.mode), y: ms2.map(x => 100 * (x.SumUy || 0)), mark: true },
          { name: '90 %', x: [1, ms2.length], y: [90, 90], color: '#c92a2a', dash: [8, 6], width: 1.6 }], { xl: 'mode', yl: opt.lang === 'id' ? 'partisipasi massa (%)' : 'mass participation (%)' }); }
      // 5.2 base shear
      h2('5.2', L.s52);
      const rsCases = Object.entries(R.cases).filter(([, c]) => c.caseType === 'ResponseSpectrum' && c.base);
      if (seis && rsCases.length) {
        const W = R.building ? R.building.W : 0, hn = R.building ? R.building.H : H, rows = [];
        rsCases.forEach(([k]) => { const def = m.cases.find(c => c.name === k) || {}, dir = def.dir === 'Y' ? 1 : 0, dl = dir ? 'y' : 'x';
          const Tdir = mc ? (mc[1].modes.slice().sort((a, b) => (b['U' + dl] || 0) - (a['U' + dl] || 0))[0] || {}).T : 0;
          const sv = RP.staticV({ SDS: seis.SDS, SD1: seis.SD1, TL: (rsF || {}).TL || 6, R: seis.R, Ie: seis.Ie, W, hn, T: Tdir, sys: seis.system }), Vt = Math.abs(((R.cases[k].base || {}).max || [])[dir] || 0);
          const f = Vt > 0 ? sv.V / Vt : 0; rows.push([k, def.dir || 'X', fx(Tdir), fx(sv.Ta), fx(sv.CuTa), fx(sv.Tuse), fx(sv.Cs, 4), fx(W, 1), fx(sv.V, 1), fx(Vt, 1), fx(Vt / sv.V, 3), f > 1 ? fx(f, 3) : '1 (OK)']);
          chk.push([`${opt.lang === 'id' ? 'Skala gaya geser dinamik' : 'Dynamic base shear scaling'} ${k}`, 'SNI 1726 §7.9.1.4', `Vt/V = ${fx(Vt / sv.V, 3)}`, f > 1 ? (opt.lang === 'id' ? `skala ×${fx(f, 3)}` : `scale ×${fx(f, 3)}`) : ok_]); if (f > 1) concl.push(`${k}: Vt = ${fx(Vt, 1)} kN < V = ${fx(sv.V, 1)} kN — ${opt.lang === 'id' ? 'skala gaya spektrum respons dengan' : 'scale the response-spectrum forces by'} ${fx(f, 3)} (SNI 1726 §7.9.1.4).`); });
        const sv0 = RP.staticV({ SDS: seis.SDS, SD1: seis.SD1, TL: 6, R: seis.R, Ie: seis.Ie, W: 1, hn, T: 0, sys: seis.system });
        table(opt.lang === 'id' ? 'Gaya geser dasar statik ekuivalen dan spektrum respons' : 'Equivalent static and response-spectrum base shear', ['Case', 'Dir.', 'T modal (s)', 'Ta (s)', 'Cu·Ta (s)', 'T used (s)', 'Cs', 'W (kN)', 'V static (kN)', 'Vt RS (kN)', 'Vt / V', 'Scale V/Vt'], rows,
          `Ta = Ct·hn^x, Ct = ${sv0.Ct}, x = ${sv0.x} (Table 18), hn = ${fx(hn, 2)} m; Cu (Table 17) = ${fx(sv0.Cu, 2)}; T used = min(T modal of the direction, Cu·Ta) (§7.8.2). Cs = SDS/(R/Ie) ≤ SD1/(T·R/Ie) (T ≤ TL) and ≥ max(0.044·SDS·Ie, 0.01) (§7.8.1.1); the limit 0.5·S1/(R/Ie) for S1 ≥ 0.6 g is not applied (S1 not stored). W = seismic weight from the mass source. Vt includes the case scale (Ie/R).`);
        p(L.scaleTxt);
      } else p(opt.lang === 'id' ? 'Perlu data desain seismik dan load case spektrum respons.' : 'Needs the seismic design data and response-spectrum load cases.');
      // 5.3 story forces, 5.4 drift, 5.5 P-Δ, 5.6 irregularities — per lateral case (RS + static earthquake)
      const pt = {}; m.patterns.forEach(q => { pt[q.name] = q.type; });
      const lat = Object.keys(R.cases).filter(k => { const c = R.cases[k], d = m.cases.find(x => x.name === k) || {}; return c.stories && c.stories.length > 1 && (c.caseType === 'ResponseSpectrum' || (c.caseType === 'LinearStatic' && (d.loads || []).some(l => pt[l.pat] === 'Quake'))); });
      h2('5.3', L.s53); lat.forEach(k => tbl(`${opt.lang === 'id' ? 'Gaya lantai' : 'Story forces'} — ${k}`, 'Story forces (story shear)', { r: R.cases[k], key: k }));
      if (lat.length) { const sr = []; lat.forEach(k => { const st_ = (R.cases[k].stories || []).slice().sort((a_, b_) => a_.z - b_.z), def = m.cases.find(c => c.name === k) || {}, dY = def.dir === 'Y';
          sr.push({ name: k, x: st_.map(q => Math.abs(dY ? q.vy : q.vx) || 0), y: st_.map(q => q.z), mark: true }); });
        chart(opt.lang === 'id' ? 'Gaya geser lantai' : 'Story shear', sr, { xl: opt.lang === 'id' ? 'gaya geser (kN)' : 'story shear (kN)', yl: 'Z (m)' }); }
      h2('5.4', L.s54);
      if (lat.length) { const sr = []; lat.forEach(k => { const st_ = (R.cases[k].stories || []).slice().sort((a_, b_) => a_.z - b_.z), def = m.cases.find(c => c.name === k) || {}, dY = def.dir === 'Y';
          sr.push({ name: k, x: st_.map(q => 1000 * Math.abs(dY ? q.uy : q.ux) || 0), y: st_.map(q => q.z), mark: true }); });
        chart(opt.lang === 'id' ? 'Perpindahan lantai (elastis)' : 'Story displacement (elastic)', sr, { xl: opt.lang === 'id' ? 'perpindahan (mm)' : 'displacement (mm)', yl: 'Z (m)' }); }
      const drSeries = []; let worst = { v: 0 };
      lat.forEach(k => { const o = tbl(`${opt.lang === 'id' ? 'Simpangan antar lantai' : 'Story drift'} — ${k}`, 'Story drifts', { r: R.cases[k], key: k }); const dr = T.driftRule(m, true);
        const sts = (R.cases[k].stories || []).slice(); drSeries.push({ name: k, x: sts.map(s => Math.max(Math.abs(s.driftX || 0), Math.abs(s.driftY || 0)) * dr.amp), y: sts.map(s => s.z) });
        (o.rows || []).forEach(rw => { if (rw[rw.length - 1] === 'EXCEEDS' || /EXCEEDS/.test(rw.join(' '))) worst.ex = (worst.ex || 0) + 1; });
        sts.forEach(s => { const v = Math.max(Math.abs(s.driftX || 0), Math.abs(s.driftY || 0)) * dr.amp; if (v > worst.v) worst = Object.assign(worst, { v, k, s: s.name, lim: dr.lim }); }); });
      if (drSeries.length) { const dr = T.driftRule(m, true), zz = drSeries[0].y; drSeries.push({ name: opt.lang === 'id' ? 'batas' : 'limit', x: [dr.lim, dr.lim], y: [Math.min(...zz), Math.max(...zz)], color: '#c92a2a', dash: [8, 6], width: 2 });
        chart(opt.lang === 'id' ? 'Simpangan desain antar lantai (Cd·Δ/(Ie·h))' : 'Design story drift ratio (Cd·Δ/(Ie·h))', drSeries.map(q => Object.assign(q, { mark: true })), { xl: opt.lang === 'id' ? 'rasio simpangan' : 'drift ratio', yl: 'Z (m)' }); }
      if (worst.k) chk.push([opt.lang === 'id' ? 'Simpangan antar lantai desain' : 'Design story drift', 'SNI 1726 §7.12.1', `${fx(worst.v, 5)} (${worst.s}) / ${worst.lim}`, worst.v <= worst.lim ? ok_ : ng_]);
      if (worst.k) concl.push(`${opt.lang === 'id' ? 'Simpangan desain maksimum' : 'Maximum design drift'} ${fx(worst.v, 5)} (${worst.k}, ${worst.s}) ${worst.v <= worst.lim ? '≤' : '>'} ${opt.lang === 'id' ? 'batas' : 'limit'} ${worst.lim} → ${worst.v <= worst.lim ? 'OK' : (opt.lang === 'id' ? 'TIDAK MEMENUHI' : 'EXCEEDS')}.`);
      // P-Δ
      h2('5.5', L.s55);
      if (seis && lat.length) { const a = T.ana(), byS = {}; let tot = 0; a.stories.forEach(s => { let w = 0; (s.nodes || []).forEach(t => { w += (+a.masses[t] || 0) * 9.81; }); byS[s.name] = w; tot += w; });
        // weight above each story; scaled to D + L from the base reactions of the dead and live cases when available
        const roles = OS.ComboGen ? OS.ComboGen.roles(m) : { D: [], L: [] }, fz = k => Math.abs((((R.cases[k] || {}).base || {}).max || [])[2] || 0);
        const DL = roles.D.concat(roles.L).reduce((s_, k) => s_ + fz(k), 0), kf = DL > 0 && tot > 0 ? DL / tot : 1, rows = [];
        lat.forEach(k => { const sts = (R.cases[k].stories || []).slice().sort((p_, q_) => q_.z - p_.z); let above = 0;
          sts.forEach((s, i) => { above += (byS[s.name] || 0); if (i === sts.length - 1) return; const def = m.cases.find(c => c.name === k) || {}, dY = def.dir === 'Y', dr = Math.abs(dY ? s.driftY : s.driftX) || 0, V = Math.abs(dY ? s.vy : s.vx) || 0;
            const th = RP.theta(above * kf, dr, V, seis.Cd); rows.push([k, s.name, fx(above * kf, 1), fx(V, 1), fx(dr, 6), fx(th.theta, 4), fx(th.max, 3), th.theta <= 0.1 ? 'θ ≤ 0.10: P-Δ may be ignored' : th.theta <= th.max ? 'P-Δ required (§7.8.7)' : 'θ > θmax: UNSTABLE, redesign']); }); });
        table(L.s55, ['Case', 'Story', 'Px (kN)', 'Vx (kN)', 'δe/hsx', 'θ', 'θmax', 'Result'], rows, `θ = Px·Δ·Ie/(Vx·hsx·Cd) with Δ = Cd·δe/Ie (§7.8.6, §7.8.7) → θ = Px·(δe/hsx)/Vx; θmax = 0.5/(β·Cd) ≤ 0.25 with β = 1 (conservative). Px = weight at and above the story from the lumped masses, scaled to D + L of the base reactions (factor ${fx(kf, 3)}). Vx from the case (includes Ie/R).`);
        const bad = rows.filter(r => /UNSTABLE/.test(r[7])).length; if (rows.length) chk.push([opt.lang === 'id' ? 'Stabilitas P-Δ (θ)' : 'P-Δ stability (θ)', 'SNI 1726 §7.8.7', `θmax = ${fx(Math.max(...rows.map(r_ => +r_[5] || 0)), 4)}`, bad ? ng_ : ok_]); if (bad) concl.push(`P-Δ: ${bad} ${opt.lang === 'id' ? 'lantai dengan θ > θmax' : 'stories with θ > θmax'}.`); }
      h2('5.6', L.s56); lat.forEach(k => { tbl(`${opt.lang === 'id' ? 'Ketidakberaturan torsi' : 'Torsional irregularity'} — ${k}`, 'Torsional irregularity (max / average drift)', { r: R.cases[k], key: k }); tbl(`${opt.lang === 'id' ? 'Kekakuan lantai' : 'Story stiffness'} — ${k}`, 'Story stiffness & soft story check', { r: R.cases[k], key: k }); });
      if (S3) { h2('5.7', L.s57);
        const grav = Object.keys(R.cases).filter(k => R.cases[k].caseType === 'LinearStatic' && R.cases[k].disp && !lat.includes(k)).slice(0, 1), dcs = grav.concat(lat).slice(0, 6);
        const dv = dcs.map(k => { const c = R.cases[k], d = V3.dmap(c.disp && c.disp.max); let um = 0; Object.values(d).forEach(u => { um = Math.max(um, Math.hypot(u[0], u[1], u[2])); });
          return { label: k, title: `${opt.lang === 'id' ? 'Bentuk deformasi' : 'Deformed shape'} — ${k}`, sub: `${c.caseType === 'ResponseSpectrum' ? (opt.lang === 'id' ? 'amplop (nilai absolut), ' : 'envelope (absolute values), ') : ''}max |u| = ${fx(1000 * um, 2)} mm`, d, sc: V3.autoScale(S3, d), uName: 'u (m)', uLabel: `|u| max ${fx(1000 * um, 2)} mm` }; });
        v3d(opt.lang === 'id' ? 'Bentuk deformasi (dibesarkan)' : 'Deformed shapes (magnified)', dv, { scale: true, anim: false, groups: [dv.map((v, i) => i).slice(0, 4)], cols: 2 });
        p(opt.lang === 'id' ? 'Diagram gaya: M3 dan V2 digambar pada bidang sumbu lokal 1-2, M2 pada bidang 1-3, gaya aksial N pada sumbu lokal 2; tarik dan momen positif berwarna oranye. Untuk spektrum respons, nilai adalah amplop absolut.' : 'Force diagrams: M3 and V2 are drawn in the local 1-2 plane, M2 in the local 1-3 plane, axial force N along local axis 2; tension and positive moment in orange. Response-spectrum values are absolute envelopes.');
        const comps = [['M3', 'kNm', -1, 'Moment M3'], ['M2', 'kNm', -1, 'Moment M2'], ['V2', 'kN', 1, 'Shear V2'], ['N', 'kN', 1, 'Axial N']], fv = [];
        dcs.forEach(k => { const c = R.cases[k]; if (!c.forces || !c.forces.max) return; comps.forEach(([cp, un, sg, nm]) => fv.push({ label: `${k} · ${cp}`, title: `${nm} — ${k}`, sub: `${un}`, diag: { vals: V3.comp(c.forces.max, cp), z: cp === 'M2' || cp === 'V3', sgn: sg, name: cp, unit: un } })); });
        const pick = fv.map((v, i) => i).filter(i => /· M[23]$/.test(fv[i].label) && !(grav.includes(fv[i].label.split(' · ')[0]) && /M2$/.test(fv[i].label))).slice(0, 4);
        v3d(opt.lang === 'id' ? 'Diagram gaya elemen' : 'Member force diagrams', fv, { scale: true, groups: [pick], cols: 2 }); }
      // 6 design
      h1(6, L.s6); h2('6.1', L.s61); tbl(opt.lang === 'id' ? 'Kriteria desain beton' : 'Concrete design criteria', 'Concrete frame design preferences (ACI 318-19)'); tbl(opt.lang === 'id' ? 'Kriteria desain baja' : 'Steel design criteria', 'Steel frame design preferences (AISC 360-16)');
      tbl(opt.lang === 'id' ? 'Kombinasi desain' : 'Design combinations', 'Design load combinations', {}, 60);
      const dsum = (title, num, o, idCol, ratioName, maxRows, keep) => { if (!o || !o.rows || !o.rows.length) { p(opt.lang === 'id' ? 'Tidak ada elemen jenis ini pada model, atau desainnya belum dijalankan.' : 'No members of this type in the model, or the design has not been run.'); return; } const iC = o.head.indexOf('Check'), iR = o.head.indexOf(ratioName);
        const nOk = o.rows.filter(r => r[iC] === 'OK').length, nNo = o.rows.length - nOk; p(`${title}: ${o.rows.length} ${opt.lang === 'id' ? 'elemen' : 'members'}, ${nOk} OK, ${nNo} NOT OK.`);
        if (nNo) concl.push(`${title}: ${nNo} ${opt.lang === 'id' ? 'elemen tidak memenuhi' : 'members NOT OK'}.`);
        const rows = o.rows.slice().sort((a, b) => (+b[iR] || 0) - (+a[iR] || 0)).slice(0, maxRows || opt.maxRows);
        const ci = keep ? keep.map(k => o.head.findIndex(x => x === k || x.startsWith(k))).filter(i => i >= 0) : o.head.map((x, i) => i);
        table(`${title} — ${opt.lang === 'id' ? 'rasio D/C terbesar' : 'highest D/C ratios'}`, ci.map(i => o.head[i]), rows.map(r => ci.map(i => r[i])), (o.note ? o.note + ' ' : '') + (keep && opt.appendix ? L.fullApp : '')); };
      const safe = f => { try { return f(); } catch (e) { return null; } };
      h2('6.2', L.s62); dsum(L.s62, 0, safe(() => DS.concreteBeams(R)), 0, 'D/C ratio', 0, ['Beam', 'Section', 'M3 max', 'M3 min', 'As prov. bottom', 'As prov. top', 'Ve (kN)', 'Av/s prov.', 'D/C ratio', 'governing', 'remarks', 'Check']);
      h2('6.3', L.s63); dsum(L.s63, 0, safe(() => DS.concreteColumns(R)), 0, 'D/C ratio', 0, ['Column', 'Section', 'Governing combo', 'Pu', 'Mu2', 'Mu3', 'ρ (%)', 'Ve (kN)', 'P–M–M ratio', 'shear ratio', 'D/C ratio', 'remarks', 'Check']);
      h2('6.4', L.s64); dsum(L.s64, 0, safe(() => tb('Concrete joint design summary (ACI 318-19 §18.8)')), 0, 'Vj/φVn', 0, ['Joint', 'Story', 'Shear direction', 'Column', 'Beams on both sides', 'Confined', 'Coefficient', 'Vj (kN)', 'φVn (kN)', 'Vj/φVn', 'hc ≥ 20db', 'Check']);
      h2('6.5', L.s65); dsum(L.s65, 0, safe(() => DS.steelFrames(R)), 0, 'D/C ratio', 0, ['Frame', 'Section', 'Type', 'Governing combo', 'Pr', 'Mr3', 'Mr2', 'Vr2', 'Equation', 'D/C ratio', 'remarks', 'Check']);
      h2('6.6', L.s66); dsum(L.s66, 0, safe(() => DS.steelConnections(R)), 0, 'Mf / φd·Mpe', 0, ['Beam', 'Section', 'Connection', 'Mpr', 'Mf at column face', 'Mf / φ', 'Vu / φVn', 'remarks', 'Check']);
      // 7 nonlinear
      const po = Object.entries(R.cases).filter(([, c]) => c.curve && c.curve.disp && c.curve.disp.length > 1), th = Object.entries(R.cases).filter(([, c]) => c.driftEnv);
      if (po.length || th.length) { h1(7, L.s7);
        if (po.length) { chart(opt.lang === 'id' ? 'Kurva kapasitas pushover' : 'Pushover capacity curves', po.map(([k, c]) => ({ name: k, x: c.curve.disp.map(Math.abs), y: c.curve.shear.map(Math.abs) })), { xl: opt.lang === 'id' ? 'perpindahan atap (m)' : 'roof displacement (m)', yl: opt.lang === 'id' ? 'gaya geser dasar (kN)' : 'base shear (kN)' });
          table(opt.lang === 'id' ? 'Ringkasan pushover' : 'Pushover summary', ['Case', 'Status', 'Vmax (kN)', 'at roof disp. (m)', 'Final roof disp. (m)', 'Vmax / W'], po.map(([k, c]) => { const v = c.curve.shear.map(Math.abs), i = v.indexOf(Math.max(...v)); return [k, c.ok ? 'OK' : (c.msg || 'stopped'), fx(v[i], 1), fx(Math.abs(c.curve.disp[i]), 4), fx(Math.abs(c.curve.disp[c.curve.disp.length - 1]), 4), R.building && R.building.W ? fx(v[i] / R.building.W, 3) : '']; })); }
        // plastic-hinge maps (pushover / time history with snapshots)
        if (S3 && R.model.hinges && R.model.hinges.length && OS.Hinge) { const HG = R.model.hinges, ord = (R.model.order || {}).nodes || [];
          Object.entries(R.cases).filter(([, c]) => c.snaps && c.snaps.length && (c.snaps[c.snaps.length - 1].hp || []).some((v, j) => OS.Hinge.classify(v, (R.model.hinges[j] || {}).ac) !== 'A')).slice(0, 3).forEach(([k, c]) => {
            const sn = c.snaps, n = sn.length, idx = [...new Set([0.25, 0.5, 0.75, 1].map(f => Math.max(0, Math.round(f * (n - 1)))))], dl = V3.dmap(sn[n - 1].disp, ord), sc = V3.autoScale(S3, dl), cnt = {};
            const views = idx.map(i => { const q = sn[i], lv = HG.map((g, j) => OS.Hinge.classify((q.hp || [])[j] || 0, g.ac)); if (i === n - 1) lv.forEach(l => { cnt[l] = (cnt[l] || 0) + 1; });
              const used = OS.Hinge.levels.filter(L_ => lv.includes(L_[0]));
              return { label: `Step ${q.step}`, title: `${opt.lang === 'id' ? 'Sendi plastis' : 'Plastic hinges'} — ${k}, step ${q.step}`, sub: `${(c.mon && c.mon.xname) || 'x'} = ${fx(q.x, 4)}${q.V ? ` · V = ${fx(Math.hypot(q.V[0], q.V[1]), 1)} kN` : ''}`,
                d: V3.dmap(q.disp, ord), sc, uName: 'u (m)', hg: HG.map((g, j) => [g.ele, g.end, OS.Hinge.color[lv[j]], lv[j] !== 'A']), legend: used.map(L_ => [L_[1], L_[0]]) }; });
            v3d(`${opt.lang === 'id' ? 'Peta sendi plastis' : 'Plastic-hinge map'} — ${k}`, views, { scale: true, groups: [views.map((v, i) => i).slice(-4)], cols: 2 });
            table(`${opt.lang === 'id' ? 'Jumlah sendi per tingkat kinerja' : 'Hinges by performance level'} — ${k} (${opt.lang === 'id' ? 'langkah akhir' : 'final step'})`, ['Level', 'Meaning', 'Hinges'], OS.Hinge.levels.map(L_ => [L_[0], L_[2], cnt[L_[0]] || 0]),
              'Levels from the plastic rotation θp and the acceptance criteria of each hinge (ASCE 41-17 Tables 10-7 / 10-8 for RC, Table 9-6 for steel): B = yield, IO / LS / CP = performance levels, C = past the peak, E = collapse.');
            if ((cnt.C || 0) + (cnt.E || 0)) concl.push(`${k}: ${(cnt.C || 0) + (cnt.E || 0)} ${opt.lang === 'id' ? 'sendi melewati kapasitas puncak (C/E)' : 'hinges past the peak strength (C / E)'}.`); }); }
        th.forEach(([k]) => tbl(`${opt.lang === 'id' ? 'Respons puncak riwayat waktu' : 'Time history peak response'} — ${k}`, 'Time history: peak story response', { r: R.cases[k], key: k }));
        const hmx = k => Math.max(0, ...((R.cases[k].hingeMax || []).map(Math.abs))), hk = Object.keys(R.cases).filter(k => R.cases[k].mon && R.cases[k].mon.hingeHist).sort((a_, b_) => hmx(b_) - hmx(a_))[0]; if (hk && OS.PostX && OS.PostX.tables) { const t = safe(() => OS.PostX.tables('hinges', R.cases[hk])); if (t && t.rows && t.rows.length) table(`${opt.lang === 'id' ? 'Sendi plastis' : 'Plastic hinges'} — ${hk}`, t.head, t.rows.slice(0, opt.maxRows).map(r => r.map(pr)), t.note); } }
        { const hk2 = Object.keys(R.cases).filter(k => R.cases[k].mon && R.cases[k].mon.hingeHist).sort((a_, b_) => Math.max(0, ...(R.cases[b_].hingeMax || []).map(Math.abs)) - Math.max(0, ...(R.cases[a_].hingeMax || []).map(Math.abs)))[0];
          if (hk2) tbl(`${opt.lang === 'id' ? 'Kerusakan per lantai terhadap waktu' : 'Damage per story over time'} — ${hk2}`, 'Damage per story over time', { r: R.cases[hk2], key: hk2 }); }
        if (OS.A41 && m.settings && (m.settings.existing || m.settings.a41)) { const a41 = safe(() => { const o_ = OS.A41.opts(m), k_ = o_.case && R.cases[o_.case] ? o_.case : OS.A41.pickCase(R); return k_ ? OS.A41.assess(m, R, k_, o_.level) : null; });
          if (a41 && a41.rows.length) { const cnt = [0.5, 1.5, 2.5, 3.5].map(v => a41.rows.filter(x => OS.A41.cat(x) === v).length), lab = opt.lang === 'id' ? ['Memenuhi — elastis / ≤ IO', 'Memenuhi — inelastis', 'Tidak memenuhi — lentur', 'Tidak memenuhi — geser / aksial / joint'] : ['OK — elastic / ≤ IO', 'OK — inelastic', 'NG — flexure', 'NG — shear / axial / joint'];
            table(`ASCE 41-17 — ${opt.lang === 'id' ? 'penerimaan per elemen' : 'member acceptance'} (${a41.key}, ${a41.level})`, [L.result, opt.lang === 'id' ? 'Jumlah elemen' : 'Members'], lab.map((l_, i_) => [l_, cnt[i_]]), a41.glob.join(' '));
            const t_ = safe(() => OS.A41.table(m, R, a41.key, a41.level)); if (t_ && t_.rows.length) { const bad = t_.rows.filter(r_ => !/^OK/.test(String(r_[14]))); if (bad.length) table(opt.lang === 'id' ? 'Elemen yang tidak memenuhi dan usulan perkuatan' : 'Failing members and retrofit suggestions', [t_.head[0], t_.head[1], t_.head[3], t_.head[8], t_.head[13], t_.head[16]], bad.slice(0, opt.maxRows).map(r_ => [r_[0], r_[1], r_[3], r_[8], r_[13], r_[16]])); }
            chk.push([`ASCE 41-17 (${a41.level})`, 'ASCE 41-17 Ch. 7–10', `${cnt[2] + cnt[3]} / ${a41.rows.length}`, cnt[2] + cnt[3] ? ng_ : ok_]); if (cnt[2] + cnt[3]) concl.push(`ASCE 41-17 ${a41.level}: ${cnt[2] + cnt[3]} ${opt.lang === 'id' ? 'elemen tidak memenuhi kriteria penerimaan' : 'members do not satisfy the acceptance criteria'}.`); } }
        if (Object.values(R.cases).some(c_ => c_.stagePD)) { const o_ = tbl(opt.lang === 'id' ? 'Tahapan konstruksi: P-Δ struktur yang sebagian terbangun' : 'Staged construction: P-Δ of the partly built structure', 'Staged construction: P-Δ of the partly built structure', {}, opt.maxRows);
          const bad = (o_.rows || []).filter(r_ => !/^OK/.test(r_[r_.length - 1])); if (bad.length) concl.push(`${opt.lang === 'id' ? 'Tahap konstruksi dengan θ > 0,10 (perlu P-Δ / bracing sementara)' : 'Construction stages with θ > 0.10 (P-Δ / temporary bracing)'}: ${[...new Set(bad.map(r_ => r_[1]))].join(', ')}.`); }
        if (OS.DCPerf && OS.Design) { const DP = OS.DCPerf, t = safe(() => DP.table(R, DP.pickCase(R))); if (t && t.rows && t.rows.length) { const ttl = `${opt.lang === 'id' ? 'Desain D/C vs kinerja nonlinear' : 'Design D/C vs nonlinear performance'} — ${t.key}`;
          const cnt = DP.CATS.map((c_, k_) => t.rows.filter(r_ => r_[11] === c_[1]).length), m = safe(() => DP.byTag(R, t.key)), fc = {}; if (m) m.forEach((v_, tag) => { fc[tag] = DP.COLORS[Math.floor(v_)]; });
          if (S3 && m && m.size) v3d(ttl, [{ label: ttl, title: ttl, sub: DP.CATS.map((c_, k_) => `${c_[0]} ${cnt[k_]}`).join(' · '), fc, legend: DP.CATS.map((c_, k_) => [DP.COLORS[k_], c_[1]]).filter((_, k_) => cnt[k_]) }], { cols: 1 });
          table(ttl, t.head, t.rows.slice(0, opt.maxRows).map(r => r.map(pr)), t.note); if (cnt[3] + cnt[4]) concl.push(`${t.key}: ${cnt[3] + cnt[4]} ${opt.lang === 'id' ? 'elemen dengan D/C ≤ 1 tetapi mencapai LS/CP pada analisis nonlinear' : 'members with D/C ≤ 1 that reach LS / CP in the nonlinear analysis'}.`); } }
    }
    // executive summary (D10): key data and the code checks collected above, placed after the table of contents
    { const ex = [], wT = (R && R.building && R.building.W) || 0, mc_ = R && Object.values(R.cases).find(c => c.modes), T1 = mc_ && mc_.modes[0] ? mc_.modes[0].T : null;
      const kd = [[opt.lang === 'id' ? 'Sistem struktur' : 'Structural system', sysName], [opt.lang === 'id' ? 'Jumlah lantai / tinggi' : 'Stories / height', `${ns} / ${fx(H, 2)} m`]];
      if (seis) kd.push(['SDS / SD1', `${seis.SDS} g / ${seis.SD1} g`], ['R / Ω0 / Cd / Ie', `${seis.R} / ${seis.Omega0} / ${seis.Cd} / ${seis.Ie}`]);
      if (seis && seis.KDS) kd.push([opt.lang === 'id' ? 'Kategori desain seismik' : 'Seismic design category', seis.KDS]);
      if (T1) kd.push([opt.lang === 'id' ? 'Periode ragam 1' : 'First mode period', `${fx(T1, 3)} s`]); if (wT) kd.push([opt.lang === 'id' ? 'Berat seismik W' : 'Seismic weight W', `${fx(wT, 1)} kN`]);
      const save = out.splice(execAt); out.push({ t: 'h1', text: L.exec }); p(opt.lang === 'id' ? `Laporan ini merangkum analisis struktur ${info.project || m.name || ''} dengan OpenSees. Pemeriksaan utama dan kesimpulan diringkas di bawah; rinciannya ada pada bab-bab berikutnya.` : `This report summarises the structural analysis of ${info.project || m.name || ''} with OpenSees. The main checks and conclusions are listed below; details follow in the chapters.`);
      table(L.keyData, [L.item, L.value], kd);
      if (chk.length) table(L.checks, [L.item, L.ref, L.value, L.result], chk, opt.lang === 'id' ? 'SNI 1726:2019 identik dengan ASCE 7-16 untuk pasal yang dikutip.' : 'SNI 1726:2019 is identical to ASCE 7-16 for the clauses cited.');
      (concl.length ? concl : [opt.lang === 'id' ? 'Tidak ada pemeriksaan yang gagal pada data yang dilaporkan.' : 'No check reported here failed.']).forEach(c => out.push({ t: 'li', text: c }));
      out.push({ t: 'break' }); save.forEach(b => out.push(b)); void ex; }
    // 8 conclusions
    h1(R ? 8 : 5, L.s8);
    if (!concl.length && R) concl.push(opt.lang === 'id' ? 'Tidak ada pemeriksaan yang gagal pada data yang dilaporkan.' : 'No check reported here failed.');
    concl.forEach(c => out.push({ t: 'li', text: c })); note(L.checkBy);
    // appendix
    if (R && opt.appendix) { out.push({ t: 'break' }); h1('A', L.app); ['Concrete design: beams (ACI 318-19)', 'Concrete design: columns (ACI 318-19)', 'Concrete joint design summary (ACI 318-19 §18.8)', 'Steel design: frames (AISC 360-16)', 'Steel moment connections (AISC 358-16)'].forEach(n => { const o = tb(n); if (!o.rows || !o.rows.length) return; const per = 11, k0 = 2, rest = o.head.map((x, i) => i).slice(k0), parts = Math.ceil(rest.length / per) || 1;
      for (let q = 0; q < parts; q++) { const ci = [...Array(k0).keys(), ...rest.slice(q * per, (q + 1) * per)]; table(n + (parts > 1 ? ` (${q + 1}/${parts})` : ''), ci.map(i => o.head[i]), o.rows.map(r => ci.map(i => r[i])), q === parts - 1 ? o.note : ''); } }); }
    return out;
  };

  // ---------- HTML (print to PDF) ----------
  const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  RP.toHtml = (doc, opt) => {
    const cov = doc.find(b => b.t === 'cover') || { title: '', rows: [] }, heads = doc.filter(b => b.t === 'h1' || b.t === 'h2');
    const DATA = { S: (doc.find(b => b.t === 'scene') || {}).S || null, figs: {}, charts: {} }; let nId = 0;
    const body = doc.map(b => {
      switch (b.t) {
        case 'chart': { const id = 'c' + (++nId); DATA.charts[id] = { series: b.series.map(q => ({ name: q.name, x: q.x, y: q.y, color: q.color, dash: q.dash, width: q.width, mark: q.mark })), xl: b.xl, yl: b.yl, xs: b.xs, ys: b.ys };
          return `<figure class="fig"><div class="ich" data-id="${id}"></div><figcaption>${esc(b.caption)}</figcaption><div class="help">hover: values · wheel: zoom · drag: pan · double-click: reset · click a legend item to hide it</div></figure>`; }
        case 'v3d': { if (!DATA.S) return b.pngs.map(q => `<figure><img src="${q.src}"><figcaption>${esc(q.caption)}</figcaption></figure>`).join('');
          const id = 'f' + (++nId); DATA.figs[id] = { views: b.views, anim: b.anim, scale: b.scale };
          return `<figure class="fig"><div class="v3d" data-id="${id}"></div><figcaption>${esc(b.caption)}</figcaption></figure>`; }
        case 'cover': return `<section class="cover"><div class="ct">${esc(b.title)}</div><div class="cn">${esc(b.name)}</div><table class="ci">${b.rows.filter(r => r[1]).map(r => `<tr><th>${esc(r[0])}</th><td>${esc(r[1])}</td></tr>`).join('')}</table><div class="cf">OpenSees Studio · OpenSees</div></section>`;
        case 'toc': return `<section class="toc"><h1>${esc(b.title)}</h1>${heads.map(x => `<div class="${x.t}">${esc(x.text)}</div>`).join('')}</section>`;
        case 'h1': return `<h1>${esc(b.text)}</h1>`; case 'h2': return `<h2>${esc(b.text)}</h2>`;
        case 'p': return `<p>${esc(b.text)}</p>`; case 'li': return `<ul><li>${esc(b.text)}</li></ul>`; case 'note': return `<p class="note">${esc(b.text)}</p>`;
        case 'break': return '<div class="pb"></div>';
        case 'img': return `<figure><img src="${b.src}"><figcaption>${esc(b.caption)}</figcaption></figure>`;
        case 'table': return `<div class="cap">${esc(b.caption)}</div><table class="t"><thead><tr>${b.head.map(x => `<th>${esc(x)}</th>`).join('')}</tr></thead><tbody>${b.rows.map(r => `<tr>${r.map(v => `<td${RP.isNum(v) ? ' class="n"' : ''}>${esc(v)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
        default: return '';
      } }).join('\n');
    return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(cov.title)} — ${esc(cov.name)}</title><style>
@page{size:A4;margin:18mm 15mm 18mm 15mm}body{font-family:Arial,Helvetica,sans-serif;font-size:10.5pt;color:#1d2530;max-width:190mm;margin:auto}
.cover{height:250mm;display:flex;flex-direction:column;justify-content:center;page-break-after:always}.ct{font-size:22pt;font-weight:700;color:#12355b;letter-spacing:.5px}.cn{font-size:16pt;margin:14px 0 30px}
.ci th{text-align:left;padding:4px 18px 4px 0;color:#555;font-weight:600}.ci td{padding:4px 0}.cf{margin-top:60px;color:#777;font-size:9pt}
.toc{page-break-after:always}.toc .h2{margin-left:18px;font-size:10pt}.toc div{padding:2px 0}
h1{font-size:15pt;color:#12355b;border-bottom:2px solid #12355b;padding-bottom:3px;margin-top:22px;page-break-after:avoid}h2{font-size:12pt;color:#12355b;margin:14px 0 6px;page-break-after:avoid}
.cap{font-weight:600;font-size:9.5pt;margin:10px 0 3px}table.t{border-collapse:collapse;width:100%;font-size:8pt;margin-bottom:4px}table.t th{background:#dde6f2;border:1px solid #8a97a8;padding:2px 4px}table.t td{border:1px solid #b8c1cc;padding:2px 4px;text-align:left}table.t td.n{text-align:right}
tr{page-break-inside:avoid}thead{display:table-header-group}.note{font-size:8.5pt;color:#555}figure{text-align:center;margin:10px 0;page-break-inside:avoid}figure img{max-width:100%;max-height:120mm}figcaption{font-size:9.5pt;font-weight:600}.pb{page-break-after:always}
.fig{border:1px solid #d5dbe3;border-radius:6px;padding:8px;background:#fafbfc}.v3d canvas{display:block;width:100%;background:#fff;border:1px solid #e1e5eb;border-radius:4px;cursor:grab}
.vbar,.vctl{display:flex;flex-wrap:wrap;gap:4px;margin:4px 0;align-items:center;font-size:8.5pt}.vbar button,.vctl button{font:inherit;border:1px solid #b8c1cc;background:#fff;border-radius:4px;padding:2px 8px;cursor:pointer}
.vbar button.on{background:#12355b;color:#fff;border-color:#12355b}.vctl label{display:flex;align-items:center;gap:4px;margin-right:8px}.hint,.help{color:#777;font-size:8pt;margin-left:auto}.help{text-align:center;margin:2px 0 0}
svg.chart{width:100%;height:auto;display:block;background:#fff;cursor:crosshair}svg .tk{font-size:11px;fill:#444}svg .ax{font-size:13px;fill:#222}
.legend{display:flex;flex-wrap:wrap;gap:12px;justify-content:center;font-size:9pt;margin-top:3px}.legend span{cursor:pointer;user-select:none}.legend span.off{opacity:.35;text-decoration:line-through}.legend i{display:inline-block;width:16px;height:4px;margin-right:5px;vertical-align:middle}
.tip{position:fixed;display:none;z-index:9;background:rgba(20,28,40,.92);color:#fff;font-size:9pt;padding:5px 8px;border-radius:4px;pointer-events:none;line-height:1.4}
@media print{.vbar,.vctl,.help,.tip{display:none!important}.fig{border:0;background:none;padding:0}}
</style></head><body>${body}${nId ? `<script>const DATA=${JSON.stringify(DATA).replace(/</g, '\\u003c')};\n${OS.Report3D.draw.toString()}\n(${OS.Report3D.runtime.toString()})(DATA, draw);<\/script>` : ''}</body></html>`;
  };

  // ---------- Word .docx ----------
  const x = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
  const run = (t, o = {}) => `<w:r><w:rPr>${o.b ? '<w:b/>' : ''}${o.sz ? `<w:sz w:val="${o.sz}"/>` : ''}${o.color ? `<w:color w:val="${o.color}"/>` : ''}</w:rPr><w:t xml:space="preserve">${x(t)}</w:t></w:r>`;
  const para = (t, style, o = {}) => `<w:p><w:pPr>${style ? `<w:pStyle w:val="${style}"/>` : ''}${o.jc ? `<w:jc w:val="${o.jc}"/>` : ''}${o.keep ? '<w:keepNext/>' : ''}${o.pb ? '<w:pageBreakBefore/>' : ''}</w:pPr>${t === '' ? '' : run(t, o)}</w:p>`;
  const b64bytes = (dataUrl) => { const s = (typeof atob === 'function' ? atob : (v) => Buffer.from(v, 'base64').toString('binary'))(dataUrl.split(',')[1]); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; };
  const pngSize = (u) => ({ w: (u[16] << 24 | u[17] << 16 | u[18] << 8 | u[19]) >>> 0, h: (u[20] << 24 | u[21] << 16 | u[22] << 8 | u[23]) >>> 0 });
  RP.docxParts = (doc) => {
    const media = [], body = [];
    const addImg = (src, caption) => { if (!src || !/^data:image\/png/.test(src)) return; const u = b64bytes(src), sz = pngSize(u), id = media.length + 1; media.push(u);
          const cx = 6120000, cy = Math.round(cx * (sz.h / Math.max(1, sz.w))), cyy = Math.min(cy, 7560000), cxx = Math.round(cyy / cy * cx);
          body.push(`<w:p><w:pPr><w:jc w:val="center"/><w:keepNext/></w:pPr><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cxx}" cy="${cyy}"/><wp:docPr id="${id}" name="Figure ${id}"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${id}" name="image${id}.png"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rImg${id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cxx}" cy="${cyy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`, para(caption, 'Caption', { jc: 'center' }));
    };
    const tableXml = (b) => {
      const cell = (v, head) => `<w:tc><w:tcPr>${head ? '<w:shd w:val="clear" w:color="auto" w:fill="DDE6F2"/>' : ''}</w:tcPr><w:p><w:pPr><w:pStyle w:val="TableText"/>${head || !RP.isNum(v) ? '' : '<w:jc w:val="right"/>'}</w:pPr>${run(v, { b: head })}</w:p></w:tc>`;
      const cellL = (v) => `<w:tc><w:p><w:pPr><w:pStyle w:val="TableText"/></w:pPr>${run(v)}</w:p></w:tc>`;
      return `<w:tbl><w:tblPr><w:tblStyle w:val="ReportTable"/><w:tblW w:w="5000" w:type="pct"/><w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(s => `<w:${s} w:val="single" w:sz="4" w:space="0" w:color="8A97A8"/>`).join('')}</w:tblBorders><w:tblLayout w:type="autofit"/><w:tblCellMar><w:left w:w="57" w:type="dxa"/><w:right w:w="57" w:type="dxa"/></w:tblCellMar></w:tblPr>` +
        `<w:tr><w:trPr><w:tblHeader/><w:cantSplit/></w:trPr>${b.head.map(v => cell(v, true)).join('')}</w:tr>` + b.rows.map(r => `<w:tr><w:trPr><w:cantSplit/></w:trPr>${r.map((v, i) => i === 0 ? cellL(v) : cell(v, false)).join('')}</w:tr>`).join('') + '</w:tbl>';
    };
    doc.forEach(b => {
      switch (b.t) {
        case 'cover': body.push(para('', null), para('', null), para(b.title, 'Title'), para(b.name, 'Subtitle'), para('', null));
          b.rows.filter(r => r[1]).forEach(r => body.push(`<w:p>${run(r[0] + ': ', { b: true })}${run(r[1])}</w:p>`)); body.push(para('OpenSees Studio · OpenSees', null, { color: '777777', sz: 18 })); break;
        case 'toc': body.push(para(b.title, 'TOCHeading', { pb: true }), ...(() => { const hs = doc.filter(x => x.t === 'h1' || x.t === 'h2'), n = hs.length;
          return hs.map((x, i) => `<w:p><w:pPr><w:pStyle w:val="TOC${x.t === 'h1' ? 1 : 2}"/></w:pPr>${i === 0 ? '<w:r><w:fldChar w:fldCharType="begin" w:dirty="true"/></w:r><w:r><w:instrText xml:space="preserve"> TOC \\o "1-2" \\h \\z \\u </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>' : ''}${run(x.text, { b: x.t === 'h1' })}${i === n - 1 ? '<w:r><w:fldChar w:fldCharType="end"/></w:r>' : ''}</w:p>`); })()); break;
        case 'h1': body.push(para(b.text, 'Heading1', { pb: true })); break;
        case 'h2': body.push(para(b.text, 'Heading2')); break;
        case 'p': body.push(para(b.text, null)); break;
        case 'li': body.push(para('• ' + b.text, null)); break;
        case 'note': body.push(para(b.text, 'Note')); break;
        case 'break': body.push('<w:p><w:r><w:br w:type="page"/></w:r></w:p>'); break;
        case 'table': body.push(para(b.caption, 'Caption', { keep: true }), tableXml(b), para('', 'Small')); break;
        case 'chart': if (b.png) addImg(b.png, b.caption); break;
        case 'v3d': b.pngs.forEach(q => addImg(q.src, q.caption)); break;
        case 'img': addImg(b.src, b.caption); break;
        default: break;
      } });
    const cov = doc.find(b => b.t === 'cover') || { name: '' };
    const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"';
    const document_ = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${NS}><w:body>${body.join('')}<w:sectPr><w:headerReference w:type="default" r:id="rHdr"/><w:footerReference w:type="default" r:id="rFtr"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="850" w:bottom="1134" w:left="1134" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr></w:body></w:document>`;
    const footer = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:ftr ${NS}><w:p><w:pPr><w:pStyle w:val="Footer"/><w:tabs><w:tab w:val="right" w:pos="9900"/></w:tabs></w:pPr>${run(cov.name, { sz: 16, color: '666666' })}<w:r><w:rPr><w:sz w:val="16"/></w:rPr><w:tab/></w:r>${run(cov.lang === 'id' ? 'Halaman ' : 'Page ', { sz: 16 })}<w:r><w:rPr><w:sz w:val="16"/></w:rPr><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:rPr><w:sz w:val="16"/></w:rPr><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r><w:r><w:rPr><w:sz w:val="16"/></w:rPr><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:rPr><w:sz w:val="16"/></w:rPr><w:t>1</w:t></w:r><w:r><w:rPr><w:sz w:val="16"/></w:rPr><w:fldChar w:fldCharType="end"/></w:r></w:p></w:ftr>`;
    const hdrTxt = [cov.title, cov.docNo, cov.rev ? (cov.lang === 'id' ? 'Rev. ' : 'Rev. ') + cov.rev : ''].filter(Boolean).join('  ·  ');
    const header = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:hdr ${NS}><w:p><w:pPr><w:pStyle w:val="Footer"/><w:jc w:val="right"/></w:pPr>${run(hdrTxt, { sz: 16, color: '666666' })}</w:p></w:hdr>`;
    const sty = (id, name, rpr, ppr, extra = '') => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/>${extra}<w:pPr>${ppr || ''}</w:pPr><w:rPr>${rpr || ''}</w:rPr></w:style>`;
    const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial" w:eastAsia="Arial"/><w:sz w:val="20"/><w:lang w:val="en-GB"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="100" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>` +
      '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>' +
      sty('Title', 'Title', '<w:b/><w:color w:val="12355B"/><w:sz w:val="44"/>', '<w:spacing w:before="2400" w:after="240"/>') + sty('Subtitle', 'Subtitle', '<w:sz w:val="32"/>', '<w:spacing w:after="600"/>') +
      sty('Heading1', 'heading 1', '<w:b/><w:color w:val="12355B"/><w:sz w:val="30"/>', '<w:keepNext/><w:spacing w:before="240" w:after="160"/><w:pBdr><w:bottom w:val="single" w:sz="12" w:space="2" w:color="12355B"/></w:pBdr><w:outlineLvl w:val="0"/>', '<w:qFormat/>') +
      sty('Heading2', 'heading 2', '<w:b/><w:color w:val="12355B"/><w:sz w:val="24"/>', '<w:keepNext/><w:spacing w:before="200" w:after="100"/><w:outlineLvl w:val="1"/>', '<w:qFormat/>') +
      sty('TOCHeading', 'TOC Heading', '<w:b/><w:color w:val="12355B"/><w:sz w:val="30"/>', '<w:spacing w:after="200"/>') +
      sty('TOC1', 'toc 1', '', '<w:spacing w:before="80" w:after="20"/>') + sty('TOC2', 'toc 2', '', '<w:spacing w:after="20"/><w:ind w:left="360"/>') +
      sty('Caption', 'caption', '<w:b/><w:sz w:val="18"/>', '<w:spacing w:before="160" w:after="60"/>') + sty('TableText', 'Table Text', '<w:sz w:val="15"/>', '<w:spacing w:after="0" w:line="240" w:lineRule="auto"/>') +
      sty('Note', 'Note', '<w:color w:val="555555"/><w:sz w:val="16"/>', '') + sty('Small', 'Small', '<w:sz w:val="8"/>', '<w:spacing w:after="0"/>') + sty('Footer', 'footer', '', '') +
      '<w:style w:type="table" w:styleId="ReportTable"><w:name w:val="Report Table"/><w:tblPr><w:tblCellMar><w:left w:w="57" w:type="dxa"/><w:right w:w="57" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style></w:styles>';
    const rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rSty" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rSet" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/><Relationship Id="rFtr" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/><Relationship Id="rHdr" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/>${media.map((u, i) => `<Relationship Id="rImg${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image${i + 1}.png"/>`).join('')}</Relationships>`;
    const files = [
      { name: '[Content_Types].xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/><Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/><Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>' },
      { name: '_rels/.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="r2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>' },
      { name: 'docProps/core.xml', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${x(cov.name)}</dc:title><dc:creator>OpenSees Studio</dc:creator></cp:coreProperties>` },
      { name: 'word/document.xml', data: document_ }, { name: 'word/styles.xml', data: styles }, { name: 'word/footer1.xml', data: footer }, { name: 'word/header1.xml', data: header },
      { name: 'word/settings.xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:updateFields w:val="true"/><w:defaultTabStop w:val="720"/></w:settings>' },
      { name: 'word/_rels/document.xml.rels', data: rels }, ...media.map((u, i) => ({ name: `word/media/image${i + 1}.png`, data: u }))];
    return files;
  };
  RP.toDocx = (doc) => OS.XLSX.zip(RP.docxParts(doc), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');

  // ---------- dialog ----------
  RP.dialog = () => {
    const h = OS.h, D = OS.Dlg, App = OS.App, m = App.M, R = App.R;
    const o = Object.assign({ lang: 'en', figures: 'yes', appendix: 'no', maxRows: 40, nModes: 12, docControl: 'yes', docNo: '', rev: '0', status: '', preparedBy: '', checkedBy: '', approvedBy: '', revisions: '' }, (m.info && m.info.doc) || {});
    const DOCK = ['docNo', 'rev', 'status', 'preparedBy', 'checkedBy', 'approvedBy', 'revisions'];
    const fname = () => ((m.info && m.info.project) || m.name || 'model').replace(/[^\w\-]+/g, '_') + (o.lang === 'id' ? '_laporan_struktur' : '_structural_report');
    const mk = () => { m.info = m.info || {}; m.info.doc = Object.fromEntries(DOCK.map(k => [k, o[k]])); return RP.build(m, R, Object.assign({ lang: o.lang, figures: o.figures === 'yes', appendix: o.appendix === 'yes', maxRows: +o.maxRows || 40, nModes: +o.nModes || 12, docControl: o.docControl === 'yes' }, m.info.doc)); };
    D.open('Structural Report (Word / PDF)', h('div', {}, D.form(o, [['lang', 'Language', 'select', ['en', 'id']], ['figures', 'Figures (3D model, mode shapes, deformed shapes, force diagrams, hinge maps, charts)', 'select', ['yes', 'no']], ['nModes', 'Mode shapes shown', 'num', 'modes 1, 2, 3 …'], ['appendix', 'Appendix with all design tables', 'select', ['no', 'yes']], ['maxRows', 'Rows per design table in the main text', 'num', 'highest D/C first'], ['docControl', 'Document control page and executive summary', 'select', ['yes', 'no']], ['docNo', 'Document no.', 'text', null, x => x.docControl === 'yes'], ['rev', 'Revision', 'text', null, x => x.docControl === 'yes'], ['status', 'Status (e.g. For review, For construction)', 'text', null, x => x.docControl === 'yes'], ['preparedBy', 'Prepared by', 'text', null, x => x.docControl === 'yes'], ['checkedBy', 'Checked by', 'text', null, x => x.docControl === 'yes'], ['approvedBy', 'Approved by', 'text', null, x => x.docControl === 'yes'], ['revisions', 'Revision history (rev; date; description — separate revisions with |)', 'text', null, x => x.docControl === 'yes']]),
      h('div', { class: 'note' }, (R ? '' : 'No results loaded: only the model data is reported. ') + 'Contents: project and codes, materials, model, loads, seismic data and spectrum, combinations, modal results, static vs. response-spectrum base shear (SNI 1726 §7.8, §7.9.1.4), story forces, drift, P-Δ stability (§7.8.7), irregularities, design summaries, nonlinear results and conclusions. ' +
        'The 3D figure is the current view: set it up before. Project data from File › Project Information; seismic data from Define › Seismic Design Data; design combinations from Show Tables › Select Combos. Word: right-click the contents › Update Field to add page numbers. HTML: interactive figures (rotate and zoom the 3D views, animate the mode shapes, hover the charts for values); Print › Save as PDF. Word: the same figures as pictures.')),
      [h('button', { class: 'btn', onclick: () => D.close() }, 'Close'),
        h('button', { class: 'btn', onclick: () => { const html = RP.toHtml(mk()); App.download(fname() + '.html', html, 'text/html'); App.toast && App.toast('Report saved — open it and Print › Save as PDF', 4000); } }, 'HTML / PDF'),
        h('button', { class: 'btn pri', onclick: () => { const blob = RP.toDocx(mk()); App.download(fname() + '.docx', blob, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'); App.toast && App.toast('Word report saved', 3000); } }, 'Word (.docx)')], '640px');
  };
})(typeof window !== 'undefined' ? window : globalThis);
