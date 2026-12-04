/* OpenSees Studio — section/material databases and an ETABS-like interactive database (table) editor */
(function (G) {
  const OS = G.OS, h = OS.h;
  const A = () => OS.App, M = () => OS.App.M, D = () => OS.Dlg;
  const btn = (t, fn, cls) => h('button', { class: 'btn ' + (cls || ''), onclick: fn }, t);
  const DB = OS.DB = {};

  // deformed (D) and plain (P) bars: nominal diameters of SNI 2052:2017; area = πd²/4, mass = 7850·A (kg/m)
  DB.rebar = ['P6', 'P8', 'P10', 'P12', 'D10', 'D13', 'D16', 'D19', 'D22', 'D25', 'D29', 'D32', 'D36', 'D40'].map(n => {
    const d = +n.slice(1); return { name: n, d, A: +(Math.PI * d * d / 4).toFixed(1), kgm: +(7850e-6 * Math.PI * d * d / 4).toFixed(3) };
  });
  // hot-rolled WF / H profiles of the Indonesian mill tables (JIS G3192 sizes, the series of SNI 07-7178), d × bf × tw × tf in mm;
  // the root radius r is not modelled (A and I slightly below the catalogue)
  DB.profiles = [
    [100, 50, 5, 7], [100, 100, 6, 8], [125, 60, 6, 8], [125, 125, 6.5, 9], [150, 75, 5, 7], [148, 100, 6, 9], [150, 150, 7, 10], [175, 90, 5, 8], [175, 175, 7.5, 11],
    [198, 99, 4.5, 7], [200, 100, 5.5, 8], [194, 150, 6, 9], [200, 200, 8, 12], [248, 124, 5, 8], [250, 125, 6, 9], [244, 175, 7, 11], [250, 250, 9, 14],
    [298, 149, 5.5, 8], [300, 150, 6.5, 9], [294, 200, 8, 12], [300, 300, 10, 15], [300, 305, 15, 15], [346, 174, 6, 9], [350, 175, 7, 11], [340, 250, 9, 14], [350, 350, 12, 19],
    [396, 199, 7, 11], [400, 200, 8, 13], [390, 300, 10, 16], [400, 400, 13, 21], [450, 200, 9, 14], [440, 300, 11, 18], [496, 199, 9, 14], [500, 200, 10, 16], [482, 300, 11, 15],
    [488, 300, 11, 18], [596, 199, 10, 15], [600, 200, 11, 17], [582, 300, 12, 17], [588, 300, 12, 20], [700, 300, 13, 24], [800, 300, 14, 26], [900, 300, 16, 28],
  ].map(([d, bf, tw, tf]) => { const A_ = 2 * bf * tf + (d - 2 * tf) * tw; return { name: (bf >= 0.9 * d ? 'H' : 'WF') + d + 'x' + bf, d, bf, tw, tf, A: +A_.toFixed(0), kgm: +(A_ * 7850e-6).toFixed(1) }; });
  // typical RC starting sizes: square columns (ρ ≈ 1.2 %, bars on four faces) and beams (≈ 0.5–0.8 % per face); stiffness modifiers of ACI 318-19 Table 6.6.3.1.1
  DB.rcTypical = () => {
    const out = [], ab = d => Math.PI * d * d / 4;
    [300, 350, 400, 450, 500, 550, 600, 700, 800, 900, 1000].forEach(b => { const dia = b <= 400 ? 16 : b <= 600 ? 19 : b <= 800 ? 22 : 25, nTot = Math.max(4, Math.ceil(0.012 * b * b / ab(dia) / 4) * 4), nf = nTot / 4 + 1;
      out.push({ name: `K${b}x${b}`, shape: 'RectRC', b, h: b, cover: 40, nbH: nf, nbB: nf, dia, tie: b <= 500 ? 10 : 13, behavior: 'Fiber', confK: 1.3, mod: { A: 1, I2: 0.7, I3: 0.7, J: 1 }, kind: 'Column', rho: +(100 * (4 * nf - 4) * ab(dia) / (b * b)).toFixed(2) }); });
    [[250, 400], [250, 500], [300, 500], [300, 600], [350, 600], [350, 700], [400, 700], [400, 800], [450, 900], [500, 1000]].forEach(([b, hh]) => { const dia = hh <= 500 ? 16 : hh <= 700 ? 19 : 22, d = hh - 60, nb = Math.max(2, Math.ceil(0.006 * b * d / ab(dia)));
      out.push({ name: `B${b}x${hh}`, shape: 'RectRC', b, h: hh, cover: 40, nbH: 2, nbB: nb, dia, tie: 10, behavior: 'Elastic', confK: 1.2, mod: { A: 1, I2: 0.35, I3: 0.35, J: 1 }, kind: 'Beam', rho: +(100 * nb * ab(dia) / (b * d)).toFixed(2) }); });
    return out;
  };
  DB.makeAisc = (kind, r, mat) => kind === 'W' ? { name: r[0], shape: 'ISteel', mat, d: r[1], bf: r[2], tw: r[3], tf: r[4], behavior: 'Elastic', mod: { A: 1, I2: 1, I3: 1, J: 1 } }
    : kind === 'HSSR' ? { name: r[0], shape: 'Box', mat, d: r[1], b: r[2], t: r[3], behavior: 'Elastic', mod: { A: 1, I2: 1, I3: 1, J: 1 } }
      : { name: r[0], shape: 'Pipe', mat, D: r[1], t: r[2], behavior: 'Elastic', mod: { A: 1, I2: 1, I3: 1, J: 1 } };
  // material grades: rebar SNI 2052:2017 (fy / fu MPa), structural steel SNI 1729 (BJ), concrete f'c with E = 4700√f'c
  DB.grades = [
    ...[['BJTS280', 280, 350], ['BJTS420B', 420, 525], ['BJTS520', 520, 650]].map(([n, fy, fu]) => ({ name: n, type: 'Rebar', fy, fu })),
    ...[['BJ34', 210, 340], ['BJ37', 240, 370], ['BJ41', 250, 410], ['BJ50', 290, 500], ['BJ55', 410, 550]].map(([n, fy, fu]) => ({ name: n, type: 'Steel', fy, fu })),
    ...[20, 25, 30, 35, 40, 45, 50].map(fc => ({ name: 'fc' + fc, type: 'Concrete', fc })),
  ];
  DB.makeMaterial = (g) => g.type === 'Concrete'
    ? { name: g.name, type: 'Concrete', model: 'Concrete02', fc: g.fc, E: Math.round(4700 * Math.sqrt(g.fc)), nu: 0.2, gamma: 24, ec0: 0.002, ecu: 0.0035, ftRatio: 0.1, lambda: 0.1, fcuRatio: 0.2 }
    : { name: g.name, type: g.type, model: 'Steel02', fy: g.fy, fu: g.fu, E: 200000, nu: 0.3, gamma: 78.5, b: 0.01, R0: 18, cR1: 0.925, cR2: 0.15 };
  DB.makeProfile = (p, mat) => ({ name: p.name, shape: 'ISteel', mat, d: p.d, bf: p.bf, tw: p.tw, tf: p.tf, behavior: 'Elastic', mod: { A: 1, I2: 1, I3: 1, J: 1 } });

  const uniqueName = (list, n) => { let k = n, c = 1; while (list.some(x => x.name === k)) k = n + '_' + (++c); return k; };
  const table = (head, rows, onPick) => {
    const tb = h('table', { class: 't', style: { fontSize: '11.5px' } }, h('tr', {}, h('th', {}, ''), ...head.map(t => h('th', {}, t))));
    const chk = rows.map(r => { const c = h('input', { type: 'checkbox' }); tb.append(h('tr', {}, h('td', {}, c), ...r.map(v => h('td', {}, String(v))))); return c; });
    return { tb, picked: () => chk.map((c, i) => c.checked ? i : -1).filter(i => i >= 0) };
  };

  // ---------- Define › Database (rebar, steel profiles, grades) ----------
  OS.Dlg.database = (tab = 'profiles') => {
    const Dl = D(), body = h('div'), tabs = h('div', { class: 'btns' });
    const show = (t) => {
      tab = t; body.innerHTML = '';
      if (t === 'tulangan') {
        const T = table(['Name', 'd (mm)', 'As (mm²)', 'Mass (kg/m)'], DB.rebar.map(r => [r.name, r.d, r.A, r.kgm]));
        body.append(h('div', { class: 'small muted' }, 'Nominal diameters per SNI 2052:2017. In RC sections enter d from this table as the bar diameter.'), T.tb);
      } else if (t === 'profiles') {
        const steels = M().materials.filter(m => m.type === 'Steel').map(m => m.name); const st = { mat: steels[0] || 'BJ41' };
        const T = table(['Name', 'd', 'bf', 'tw', 'tf', 'A (mm²)', 'Mass (kg/m)'], DB.profiles.map(p => [p.name, p.d, p.bf, p.tw, p.tf, p.A, p.kgm]));
        body.append(h('div', { class: 'small muted' }, 'WF / H profiles of the Indonesian mill tables (JIS G3192 sizes, the series covered by SNI 07-7178). The root radius r is not modelled, so A and I are slightly below the catalogue.'),
          Dl.form(st, [['mat', 'Material', 'select', () => M().materials.filter(m => m.type !== 'Concrete').map(m => m.name)]]), T.tb,
          h('div', { class: 'btns' }, btn('Create sections from selected profiles', () => {
            const ps = T.picked(); if (!ps.length) return OS.say('Tick some profiles first.');
            ps.forEach(i => { const p = DB.profiles[i]; if (!M().frameSections.some(s => s.name === p.name)) M().frameSections.push(DB.makeProfile(p, st.mat)); });
            A().changed(); A().toast(`${ps.length} sections added`);
          }, 'pri')));
      } else if (t === 'aisc') {
        const steels = M().materials.filter(m => m.type !== 'Concrete').map(m => m.name), st = { mat: steels[0] || 'BJ41', kind: 'W', q: '' };
        const lists = { W: ['W shapes', ['Label', 'd', 'bf', 'tw', 'tf', 'A (mm²)', 'kg/m'], r => [r[0], r[1], r[2], r[3], r[4], r[5], r[6]]], HSSR: ['HSS rectangular / square', ['Label', 'Ht', 'B', 't design', 'A (mm²)', 'kg/m'], r => [r[0], r[1], r[2], r[3], r[4], r[5]]], HSSC: ['HSS round (pipe)', ['Label', 'OD', 't design', 'A (mm²)', 'kg/m'], r => [r[0], r[1], r[2], r[3], r[4]]] };
        const box = h('div', { style: { maxHeight: '46vh', overflow: 'auto' } }); let T = null, rowsNow = [];
        const draw = () => { const L = lists[st.kind], q = st.q.toUpperCase().replace(/\s/g, ''); rowsNow = ((OS.AISC || {})[st.kind] || []).filter(r => !q || r[0].includes(q)); T = table(L[1], rowsNow.map(L[2])); box.innerHTML = ''; box.append(T.tb); };
        body.append(h('div', { class: 'small muted' }, 'AISC Shapes Database v16.0, SI labels and dimensions in mm (HSS with the design wall thickness 0.93·tnom). Filter by label, e.g. W310 or HSS203.'),
          Dl.form(st, [['mat', 'Material', 'select', () => M().materials.filter(m => m.type !== 'Concrete').map(m => m.name)], ['kind', 'Family', 'select', ['W', 'HSSR', 'HSSC']]], () => draw()),
          h('input', { type: 'search', placeholder: 'Filter label…', oninput: e => { st.q = e.target.value; draw(); } }), box,
          h('div', { class: 'btns' }, btn('Create sections from selected shapes', () => { const ps = T.picked(); if (!ps.length) return OS.say('Tick some shapes first.'); let k = 0;
            ps.forEach(i => { const r = rowsNow[i]; if (!M().frameSections.some(s => s.name === r[0])) { M().frameSections.push(DB.makeAisc(st.kind, r, st.mat)); k++; } }); A().changed(); A().toast(`${k} sections added`); }, 'pri')));
        draw();
      } else if (t === 'rc') {
        const conc = M().materials.filter(m => m.type === 'Concrete').map(m => m.name), reb = M().materials.filter(m => m.type === 'Rebar').map(m => m.name), st = { mat: conc[0] || 'fc30', rebarMat: reb[0] || 'BJTS420' }, L = DB.rcTypical();
        const T = table(['Name', 'Use', 'b × h (mm)', 'Bars', 'ρ (%)', 'Ties', 'Behavior', 'Stiffness modifier I'], L.map(x => [x.name, x.kind, `${x.b} × ${x.h}`, x.kind === 'Column' ? `${4 * x.nbH - 4}D${x.dia}` : `${x.nbB}D${x.dia} top + bottom`, x.rho + (x.kind === 'Beam' ? ' per face' : ''), `D${x.tie}`, x.behavior, x.mod.I3]));
        body.append(h('div', { class: 'small muted' }, 'Typical starting sizes for RC frames: square columns with ρ ≈ 1.2 % on four faces (ACI 318-19 limits 1–8 %, special frames ≤ 6 %), beams with ≈ 0.6 % per face; cover 40 mm; cracked-section stiffness modifiers 0.70 (columns) and 0.35 (beams), ACI 318-19 Table 6.6.3.1.1. Check them with the design tables.'),
          Dl.form(st, [['mat', 'Concrete', 'select', () => M().materials.filter(m => m.type === 'Concrete').map(m => m.name)], ['rebarMat', 'Rebar', 'select', () => M().materials.filter(m => m.type === 'Rebar').map(m => m.name)]]), T.tb,
          h('div', { class: 'btns' }, btn('Create sections from selected sizes', () => { const ps = T.picked(); if (!ps.length) return OS.say('Tick some sizes first.'); let k = 0;
            ps.forEach(i => { const x = Object.assign({}, L[i], { mat: st.mat, rebarMat: st.rebarMat }); delete x.kind; delete x.rho; if (!M().frameSections.some(s => s.name === x.name)) { M().frameSections.push(x); k++; } }); A().changed(); A().toast(`${k} sections added`); }, 'pri')));
      } else {
        const T = table(['Name', 'Type', "f'c / fy (MPa)", 'fu (MPa)', 'E (MPa)'], DB.grades.map(g => [g.name, g.type, g.fc || g.fy, g.fu || '-', g.type === 'Concrete' ? Math.round(4700 * Math.sqrt(g.fc)) : 200000]));
        body.append(h('div', { class: 'small muted' }, "Rebar per SNI 2052:2017, structural steel per SNI 1729, concrete with E = 4700√f'c (SNI 2847). Default models Concrete02 / Steel02, editable in Define › Materials."), T.tb,
          h('div', { class: 'btns' }, btn('Create materials from selected grades', () => {
            const ps = T.picked(); if (!ps.length) return OS.say('Tick at least one grade first.');
            ps.forEach(i => { const g = DB.grades[i]; const m = DB.makeMaterial(g); m.name = uniqueName(M().materials, m.name); M().materials.push(m); });
            A().changed(); A().toast(`${ps.length} materials added`);
          }, 'pri')));
      }
      tabs.querySelectorAll('button').forEach(b => b.classList.toggle('pri', b.dataset.t === tab));
    };
    [['profiles', 'WF/H Indonesia'], ['aisc', 'AISC W / HSS'], ['rc', 'RC typical'], ['tulangan', 'Rebar'], ['mutu', 'Material grades']].forEach(([k, l]) => { const b = btn(l, () => show(k)); b.dataset.t = k; tabs.append(b); });
    show(tab);
    Dl.open('Section & Material Database', h('div', {}, tabs, body), null, '860px');
  };

  // ---------- Edit › Database Interaktif (ETABS-like tables) ----------
  const s3 = v => Array.isArray(v) ? v.join('') : v;
  const TABLES = () => {
    const m = M();
    return {
      'Material': { rows: () => m.materials, key: 'name', cols: ['name', 'type', 'model', 'fc', 'E', 'fy', 'fu', 'nu', 'gamma', 'ec0', 'ecu', 'b'] },
      'Frame Sections': { rows: () => m.frameSections, key: 'name', cols: ['name', 'shape', 'mat', 'rebarMat', 'behavior', 'b', 'h', 'D', 'd', 'bf', 'tf', 'tw', 't', 'cover', 'nbH', 'nbB', 'dia', 'tie', 'confK', 'elem', 'integ', 'lp', 'hingeMat', 'acType', 'mod.I2', 'mod.I3'] },
      'Shell Sections': { rows: () => m.shellSections, key: 'name', cols: ['name', 'model', 'mat', 't', 'rebarMat', 'rhoV', 'rhoH', 'dist'] },
      'Frame (assignment)': { rows: () => m.frames, key: 'id', ro: ['id', 'i', 'j', 'L'], cols: ['id', 'kind', 'sec', 'angle', 'i', 'j', 'L'], calc: { L: f => { const a = OS.nodeById(m, f.i), b = OS.nodeById(m, f.j); return a && b ? +Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z).toFixed(3) : ''; } }, select: true },
      'Joint': { rows: () => m.nodes, key: 'id', ro: ['id'], cols: ['id', 'x', 'y', 'z', 'restraint', 'spring'], fmt: { restraint: s3 }, parse: { restraint: v => String(v).replace(/[^01]/g, '').padEnd(6, '0').slice(0, 6).split('').map(Number) }, select: true },
      'Area (assignment)': { rows: () => m.areas, key: 'id', ro: ['id'], cols: ['id', 'kind', 'sec'], select: true },
      'Frame Loads': { rows: () => m.loads.frame, cols: ['frame', 'pat', 'dir', 'w'], add: () => ({ frame: '', pat: (m.patterns[0] || {}).name, dir: 'Gravity', w: 0 }) },
      'Joint Loads': { rows: () => m.loads.nodal, cols: ['node', 'pat', 'F'], fmt: { F: v => (v || []).join(' ') }, parse: { F: v => String(v).trim().split(/[\s,;]+/).map(Number).concat([0, 0, 0, 0, 0, 0]).slice(0, 6) }, add: () => ({ node: '', pat: (m.patterns[0] || {}).name, F: [0, 0, 0, 0, 0, 0] }) },
      'Area Loads': { rows: () => m.loads.area, cols: ['area', 'pat', 'q'], add: () => ({ area: '', pat: (m.patterns[0] || {}).name, q: 0 }) },
      'Load Pattern': { rows: () => m.patterns, key: 'name', cols: ['name', 'type', 'sw'] },
      'Load Case': { rows: () => m.cases, key: 'name', ro: ['type'], cols: ['name', 'type', 'loads'], fmt: { loads: v => (v || []).map(l => `${l.pat}*${l.sf}`).join(' + ') }, parse: { loads: v => String(v).split('+').map(t => t.trim()).filter(Boolean).map(t => { const [p, f] = t.split('*'); return { pat: p.trim(), sf: +(f ?? 1) }; }) } },
      'Combinations': { rows: () => m.combos, key: 'name', cols: ['name', 'type', 'items'], fmt: { items: v => (v || []).map(l => `${l.c}*${l.sf}`).join(' + ') }, parse: { items: v => String(v).split('+').map(t => t.trim()).filter(Boolean).map(t => { const [c, f] = t.split('*'); return { c: c.trim(), sf: +(f ?? 1) }; }) }, add: () => ({ name: uniqueName(m.combos, 'COMB'), type: 'Linear', items: [] }) },
    };
  };
  const getK = (o, k) => k.split('.').reduce((a, p) => a == null ? a : a[p], o);
  const setK = (o, k, v) => { const ps = k.split('.'); let a = o; ps.slice(0, -1).forEach(p => { a[p] = a[p] || {}; a = a[p]; }); a[ps[ps.length - 1]] = v; };
  const coerce = (v, old) => { const s = String(v).trim(); if (s === '') return undefined; if (typeof old === 'number' || old === undefined) { const n = Number(s.replace(',', '.')); if (isFinite(n)) return n; } return s; };

  DB.TABLES = TABLES;
  // write one cell of a table row (same rules as editing the cell): read-only and calculated columns are skipped, renames update references
  const writeCell = (name, t, rows, r, c, v) => {
    if ((t.ro || []).includes(c) || (t.calc && t.calc[c])) return false;
    const old = getK(r, c), nv = t.parse && t.parse[c] ? t.parse[c](v) : coerce(v, old);
    if (c === t.key && typeof nv === 'string' && old !== nv) { if (rows.some(x => x !== r && x[t.key] === nv)) { OS.say && OS.say('Name already in use: ' + nv); return false; }
      const Dl = D(); if (Dl && Dl.rename && ['Material', 'Frame Sections', 'Shell Sections', 'Load Pattern', 'Load Case', 'Combinations'].includes(name)) { const kind = { 'Material': 'material', 'Frame Sections': 'frameSection', 'Shell Sections': 'shellSection', 'Load Pattern': 'pattern', 'Load Case': 'case', 'Combinations': 'combo' }[name]; try { Dl.rename(kind, old, nv); } catch (e) { /* keep */ } } }
    if (nv === undefined) { const ps = c.split('.'); let a = r; ps.slice(0, -1).forEach(p => { a = a && a[p]; }); if (a) delete a[ps[ps.length - 1]]; } else setK(r, c, nv);
    return true;
  };
  DB.writeCell = writeCell;
  // paste Excel text (tab-separated) into a table.
  //  · with a header row naming columns: rows matched by key (updated) or added; Joint rows without id → new joints at x, y, z;
  //    Frame rows with xi yi zi xj yj zj (and sec, kind) → new joints and frames
  //  · without a header and with at: { row, col } → an Excel-like block written from that cell over the shown rows (vis), new rows added at the end when allowed
  DB.applyTSV = (name, txt, at, vis) => {
    const m = M(), T = TABLES(), t = T[name], rows = t.rows(); let up = 0, add = 0, skip = 0;
    const lines = String(txt).replace(/\r/g, '').split('\n').filter(l => l.trim()); if (!lines.length) return { up, add, skip };
    const cells = lines.map(l => l.split('\t').map(x => x.trim()));
    const canAdd = !!t.add || ['Material', 'Frame Sections', 'Shell Sections', 'Load Pattern', 'Load Case'].includes(name);
    const hdr = cells[0].map(x => x.replace(/\s*\(.*\)$/, ''));
    const geoF = name === 'Frame (assignment)' && ['xi', 'yi', 'zi', 'xj', 'yj', 'zj'].every(k => hdr.includes(k)), geoJ = name === 'Joint' && ['x', 'y', 'z'].every(k => hdr.includes(k)) && !hdr.includes('id');
    if (geoF) { cells.slice(1).forEach(v => { const g = k => +String(v[hdr.indexOf(k)] ?? '').replace(',', '.'); const vals = ['xi', 'yi', 'zi', 'xj', 'yj', 'zj'].map(g); if (!vals.every(isFinite)) { skip++; return; }
        const a = OS.getNode(m, vals[0], vals[1], vals[2]), b = OS.getNode(m, vals[3], vals[4], vals[5]), sec = v[hdr.indexOf('sec')] || (m.frameSections[0] || {}).name, kind = v[hdr.indexOf('kind')] || undefined;
        const n0 = m.frames.length, f = OS.addFrame(m, a, b, sec, kind); if (!f) { skip++; return; } if (m.frames.length > n0) add++; else up++; if (hdr.includes('angle')) f.angle = +v[hdr.indexOf('angle')] || 0; });
      return { up, add, skip }; }
    if (geoJ) { cells.slice(1).forEach(v => { const g = k => +String(v[hdr.indexOf(k)] ?? '').replace(',', '.'); const x = g('x'), y = g('y'), z = g('z'); if (![x, y, z].every(isFinite)) { skip++; return; }
        const n0 = m.nodes.length, nd = OS.getNode(m, x, y, z); if (m.nodes.length > n0) add++; else up++; if (hdr.includes('restraint')) writeCell(name, t, rows, nd, 'restraint', v[hdr.indexOf('restraint')]); });
      return { up, add, skip }; }
    if (hdr.every(x => t.cols.includes(x))) {
      cells.slice(1).forEach(v => { let r = t.key ? rows.find(x => String(x[t.key]) === String(v[hdr.indexOf(t.key)] ?? '')) : null;
        if (!r) { if (!canAdd) { skip++; return; } r = t.add ? t.add() : {}; rows.push(r); add++; } else up++;
        hdr.forEach((c, k) => { if (v[k] !== undefined && v[k] !== '') writeCell(name, t, rows, r, c, v[k]); }); });
      return { up, add, skip };
    }
    // block paste
    const list = vis || rows, r0 = at ? at.row : 0, c0 = at ? at.col : 0;
    cells.forEach((v, i) => { let r = list[r0 + i];
      if (!r) { if (!canAdd || t.key && !t.add && !['Material', 'Frame Sections', 'Shell Sections', 'Load Pattern', 'Load Case'].includes(name)) { skip++; return; } r = t.add ? t.add() : {}; rows.push(r); if (list !== rows) list.push(r); add++; } else up++;
      v.forEach((x, k) => { const c = t.cols[c0 + k]; if (c && x !== '') writeCell(name, t, rows, r, c, x); }); });
    return { up, add, skip };
  };
  // set one column to a value on many rows (bulk edit of the filtered rows)
  DB.fill = (name, list, col, value) => { const T = TABLES(), t = T[name], rows = t.rows(); let k = 0; list.forEach(r => { if (writeCell(name, t, rows, r, col, value)) k++; }); return k; };

  OS.Dlg.dbTables = (name) => {
    const Dl = D(), T = TABLES(); name = name || 'Frame (assignment)';
    const sel = h('select', { onchange: e => OS.Dlg.dbTables(e.target.value) }); Object.keys(T).forEach(k => sel.append(h('option', { value: k }, k))); sel.value = name;
    const t = T[name], rows = t.rows(), filt = { q: '' };
    const wrap = h('div', { style: { maxHeight: '58vh', overflow: 'auto', border: '1px solid #d0d7e2' } });
    const val = (r, c) => t.calc && t.calc[c] ? t.calc[c](r) : t.fmt && t.fmt[c] ? t.fmt[c](getK(r, c)) : getK(r, c);
    const write = (r, c, v) => writeCell(name, t, rows, r, c, v);
    let shown = [];
    const render = () => {
      wrap.innerHTML = '';
      const tb = h('table', { class: 't', style: { fontSize: '11.5px', whiteSpace: 'nowrap' } }, h('tr', {}, h('th', {}, '#'), ...t.cols.map(c => h('th', {}, c)), h('th', {}, '')));
      const q = filt.q.toLowerCase(); shown = [];
      rows.forEach((r, i) => {
        if (q && !t.cols.some(c => String(val(r, c) ?? '').toLowerCase().includes(q))) return;
        const ri = shown.length; shown.push(r);
        const tr = h('tr', {}, h('td', { class: 'muted', style: { cursor: t.select ? 'pointer' : 'default' }, title: t.select ? 'Select in model' : '', onclick: () => { if (!t.select) return; A().sel.clear(); A().sel.add(r.id); A().refreshSel(); A().toast('Selected: ' + r.id); } }, String(i + 1)));
        t.cols.forEach(c => {
          const ro = (t.ro || []).includes(c) || (t.calc && t.calc[c]); const v = val(r, c);
          tr.append(h('td', { contentEditable: ro ? 'false' : 'true', style: { background: ro ? '#f1f3f6' : '', minWidth: '44px' }, onpaste: e => { const txt = (e.clipboardData || G.clipboardData).getData('text'); if (!/[\t\n]/.test(txt.trim())) return; e.preventDefault(); A().snapshot && A().snapshot(); const res = DB.applyTSV(name, txt, { row: ri, col: t.cols.indexOf(c) }, shown); A().changed(); render(); A().toast(`Pasted: ${res.up} rows updated, ${res.add} added${res.skip ? ', ' + res.skip + ' skipped' : ''}`); }, onblur: e => { const nv = e.target.textContent; if (String(v ?? '') !== nv) { A().snapshot && A().snapshot(); write(r, c, nv); A().changed(); render(); } }, onkeydown: e => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } } }, v == null ? '' : String(v)));
        });
        tr.append(h('td', {}, t.key && ['Frame (assignment)', 'Joint', 'Area (assignment)'].includes(name) ? '' : h('button', { class: 'btn', title: 'Delete row', onclick: () => { A().snapshot && A().snapshot(); rows.splice(i, 1); A().changed(); render(); } }, '×')));
        tb.append(tr);
      });
      wrap.append(tb);
    };
    const toTSV = () => [t.cols.join('\t')].concat(rows.map(r => t.cols.map(c => { const v = val(r, c); return v == null ? '' : String(v); }).join('\t'))).join('\n');
    const pasteTSV = (txt) => { A().snapshot && A().snapshot(); const res = DB.applyTSV(name, txt, null, null); A().changed(); render(); A().toast(`${res.up} rows updated, ${res.add} rows added${res.skip ? ', ' + res.skip + ' skipped' : ''}`); };
    const fillSt = { col: t.cols.find(c => !(t.ro || []).includes(c) && !(t.calc && t.calc[c]) && c !== t.key) || t.cols[0], v: '' };
    const fillCol = h('select', { onchange: e => { fillSt.col = e.target.value; } }); t.cols.filter(c => !(t.ro || []).includes(c) && !(t.calc && t.calc[c])).forEach(c => fillCol.append(h('option', { value: c }, c))); fillCol.value = fillSt.col;
    const fillBar = h('div', { style: { display: 'flex', gap: '6px', alignItems: 'center', margin: '6px 0' } }, h('b', {}, 'Bulk edit'), h('span', { class: 'small' }, 'set'), fillCol, h('span', { class: 'small' }, 'to'), h('input', { type: 'text', style: { width: '140px' }, oninput: e => { fillSt.v = e.target.value; } }),
      btn('Apply to the shown rows', () => { if (!shown.length) return; A().snapshot && A().snapshot(); const k = DB.fill(name, shown, fillSt.col, fillSt.v); A().changed(); render(); A().toast(`${fillSt.col} set on ${k} rows`); }), h('span', { class: 'small muted' }, '(use the filter to choose the rows)'));
    const pasteBox = h('textarea', { placeholder: 'Paste from Excel here (the first row may be column headers), then click Apply', style: { width: '100%', height: '64px', fontFamily: 'monospace', fontSize: '11px' } });
    render();
    Dl.open('Interactive Database — model tables (click a cell to edit)', h('div', {},
      h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center', marginBottom: '6px' } }, h('b', {}, 'Table'), sel, h('input', { type: 'search', placeholder: 'Filter…', oninput: e => { filt.q = e.target.value; render(); } }), h('span', { class: 'small muted' }, `${rows.length} rows`)),
      wrap,
      h('div', { class: 'btns' }, t.add ? btn('+ Row', () => { rows.push(t.add()); A().changed(); render(); }) : null,
        btn('Copy to Excel (TSV)', () => Dl.copyText(toTSV())), btn('Download CSV', () => A().download(name.replace(/\W+/g, '_') + '.csv', toTSV().replace(/\t/g, ','), 'text/csv'))),
      fillBar, pasteBox, h('div', { class: 'btns' }, btn('Apply paste', () => { pasteTSV(pasteBox.value); pasteBox.value = ''; }, 'pri')),
      h('div', { class: 'small muted' }, 'Paste from Excel: Ctrl+V in a cell writes the copied block from that cell down and right (rows added at the end where the table allows it), or paste a block with a header row in the box below to update rows by name / id. New joints: a block with columns x, y, z (and restraint). New frames: columns xi, yi, zi, xj, yj, zj, sec, kind. Grey cells are read-only. Renaming a material/section/pattern/case also updates everything that refers to it. Joint restraints are 6 digits (UX UY UZ RX RY RZ), e.g. 111111 = fixed. Joint load F: Fx Fy Fz Mx My Mz. Combinations/load cases: "DEAD*1.2 + LIVE*1.6".')),
      [btn('Close', () => Dl.close(), 'pri')], 'min(1200px,97vw)');
  };
})(typeof window !== 'undefined' ? window : globalThis);
