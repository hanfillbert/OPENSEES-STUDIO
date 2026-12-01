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
  // hot-rolled WF / H profiles, JIS G3192 sizes common in Indonesia (d × bf × tw × tf, mm); root radius r is not modelled
  DB.profiles = [
    ['WF150x75', 150, 75, 5, 7], ['WF200x100', 200, 100, 5.5, 8], ['WF250x125', 250, 125, 6, 9], ['WF300x150', 300, 150, 6.5, 9], ['WF350x175', 350, 175, 7, 11],
    ['WF400x200', 400, 200, 8, 13], ['WF450x200', 450, 200, 9, 14], ['WF500x200', 500, 200, 10, 16], ['WF600x200', 600, 200, 11, 17], ['WF700x300', 700, 300, 13, 24],
    ['WF800x300', 800, 300, 14, 26], ['WF900x300', 900, 300, 16, 28],
    ['H100x100', 100, 100, 6, 8], ['H125x125', 125, 125, 6.5, 9], ['H150x150', 150, 150, 7, 10], ['H175x175', 175, 175, 7.5, 11], ['H200x200', 200, 200, 8, 12],
    ['H250x250', 250, 250, 9, 14], ['H300x300', 300, 300, 10, 15], ['H350x350', 350, 350, 12, 19], ['H400x400', 400, 400, 13, 21],
  ].map(([name, d, bf, tw, tf]) => { const A_ = 2 * bf * tf + (d - 2 * tf) * tw; return { name, d, bf, tw, tf, A: +A_.toFixed(0), kgm: +(A_ * 7850e-6).toFixed(1) }; });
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
        body.append(h('div', { class: 'small muted' }, 'WF/H profiles, JIS G3192 sizes (common in Indonesia). The root radius r is not modelled, so A and I are slightly below the mill tables.'),
          Dl.form(st, [['mat', 'Material', 'select', () => M().materials.filter(m => m.type !== 'Concrete').map(m => m.name)]]), T.tb,
          h('div', { class: 'btns' }, btn('Create sections from selected profiles', () => {
            const ps = T.picked(); if (!ps.length) return OS.say('Tick some profiles first.');
            ps.forEach(i => { const p = DB.profiles[i]; if (!M().frameSections.some(s => s.name === p.name)) M().frameSections.push(DB.makeProfile(p, st.mat)); });
            A().changed(); A().toast(`${ps.length} sections added`);
          }, 'pri')));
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
    [['profiles', 'Steel WF/H profiles'], ['tulangan', 'Rebar'], ['mutu', 'Material grades']].forEach(([k, l]) => { const b = btn(l, () => show(k)); b.dataset.t = k; tabs.append(b); });
    show(tab);
    Dl.open('Section & Material Database', h('div', {}, tabs, body), null, '760px');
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

  OS.Dlg.dbTables = (name) => {
    const Dl = D(), T = TABLES(); name = name || 'Frame (assignment)';
    const sel = h('select', { onchange: e => OS.Dlg.dbTables(e.target.value) }); Object.keys(T).forEach(k => sel.append(h('option', { value: k }, k))); sel.value = name;
    const t = T[name], rows = t.rows(), filt = { q: '' };
    const wrap = h('div', { style: { maxHeight: '58vh', overflow: 'auto', border: '1px solid #d0d7e2' } });
    const val = (r, c) => t.calc && t.calc[c] ? t.calc[c](r) : t.fmt && t.fmt[c] ? t.fmt[c](getK(r, c)) : getK(r, c);
    const write = (r, c, v) => {
      if ((t.ro || []).includes(c) || (t.calc && t.calc[c])) return;
      const old = getK(r, c), nv = t.parse && t.parse[c] ? t.parse[c](v) : coerce(v, old);
      if (c === t.key && typeof nv === 'string' && old !== nv) { if (rows.some(x => x !== r && x[t.key] === nv)) return OS.say('Name already in use: ' + nv); if (Dl.rename && ['Material', 'Frame Sections', 'Shell Sections', 'Load Pattern', 'Load Case', 'Combinations'].includes(name)) { const kind = { 'Material': 'material', 'Frame Sections': 'frameSec', 'Shell Sections': 'shellSec', 'Load Pattern': 'pattern', 'Load Case': 'case', 'Combinations': 'combo' }[name]; try { Dl.rename(kind, old, nv); } catch (e) { /* references not updated */ } } }
      if (nv === undefined) { const ps = c.split('.'); let a = r; ps.slice(0, -1).forEach(p => { a = a && a[p]; }); if (a) delete a[ps[ps.length - 1]]; } else setK(r, c, nv);
    };
    const render = () => {
      wrap.innerHTML = '';
      const tb = h('table', { class: 't', style: { fontSize: '11.5px', whiteSpace: 'nowrap' } }, h('tr', {}, h('th', {}, '#'), ...t.cols.map(c => h('th', {}, c)), h('th', {}, '')));
      const q = filt.q.toLowerCase();
      rows.forEach((r, i) => {
        if (q && !t.cols.some(c => String(val(r, c) ?? '').toLowerCase().includes(q))) return;
        const tr = h('tr', {}, h('td', { class: 'muted', style: { cursor: t.select ? 'pointer' : 'default' }, title: t.select ? 'Select in model' : '', onclick: () => { if (!t.select) return; A().sel.clear(); A().sel.add(r.id); A().refreshSel(); A().toast('Selected: ' + r.id); } }, String(i + 1)));
        t.cols.forEach(c => {
          const ro = (t.ro || []).includes(c) || (t.calc && t.calc[c]); const v = val(r, c);
          tr.append(h('td', { contentEditable: ro ? 'false' : 'true', style: { background: ro ? '#f1f3f6' : '', minWidth: '44px' }, onblur: e => { const nv = e.target.textContent; if (String(v ?? '') !== nv) { A().snapshot && A().snapshot(); write(r, c, nv); A().changed(); render(); } }, onkeydown: e => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } } }, v == null ? '' : String(v)));
        });
        tr.append(h('td', {}, t.key && ['Frame (assignment)', 'Joint', 'Area (assignment)'].includes(name) ? '' : h('button', { class: 'btn', title: 'Delete row', onclick: () => { A().snapshot && A().snapshot(); rows.splice(i, 1); A().changed(); render(); } }, '×')));
        tb.append(tr);
      });
      wrap.append(tb);
    };
    const toTSV = () => [t.cols.join('\t')].concat(rows.map(r => t.cols.map(c => { const v = val(r, c); return v == null ? '' : String(v); }).join('\t'))).join('\n');
    const pasteTSV = (txt) => {
      const lines = txt.replace(/\r/g, '').split('\n').filter(l => l.trim()); if (!lines.length) return;
      let head = lines[0].split('\t').map(s => s.trim()); let data = lines.slice(1);
      if (!head.every(hd => t.cols.includes(hd))) { head = t.cols; data = lines; }
      let up = 0, add = 0; A().snapshot && A().snapshot();
      data.forEach(l => {
        const v = l.split('\t'); let r = t.key ? rows.find(x => String(x[t.key]) === String(v[head.indexOf(t.key)] ?? '').trim()) : null;
        if (!r) { if (!t.add && !['Material', 'Frame Sections', 'Shell Sections', 'Load Pattern', 'Load Case'].includes(name)) return; r = t.add ? t.add() : {}; rows.push(r); add++; } else up++;
        head.forEach((c, k) => { if (v[k] !== undefined && v[k] !== '') write(r, c, v[k]); });
      });
      A().changed(); render(); A().toast(`${up} rows updated, ${add} rows added`);
    };
    const pasteBox = h('textarea', { placeholder: 'Paste from Excel here (the first row may be column headers), then click Apply', style: { width: '100%', height: '64px', fontFamily: 'monospace', fontSize: '11px' } });
    render();
    Dl.open('Interactive Database — model tables (click a cell to edit)', h('div', {},
      h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center', marginBottom: '6px' } }, h('b', {}, 'Table'), sel, h('input', { type: 'search', placeholder: 'Filter…', oninput: e => { filt.q = e.target.value; render(); } }), h('span', { class: 'small muted' }, `${rows.length} rows`)),
      wrap,
      h('div', { class: 'btns' }, t.add ? btn('+ Row', () => { rows.push(t.add()); A().changed(); render(); }) : null,
        btn('Copy to Excel (TSV)', () => Dl.copyText(toTSV())), btn('Download CSV', () => A().download(name.replace(/\W+/g, '_') + '.csv', toTSV().replace(/\t/g, ','), 'text/csv'))),
      pasteBox, h('div', { class: 'btns' }, btn('Apply paste', () => { pasteTSV(pasteBox.value); pasteBox.value = ''; }, 'pri')),
      h('div', { class: 'small muted' }, 'Grey cells are read-only. Renaming a material/section/pattern/case also updates everything that refers to it. Joint restraints are 6 digits (UX UY UZ RX RY RZ), e.g. 111111 = fixed. Joint load F: Fx Fy Fz Mx My Mz. Combinations/load cases: "DEAD*1.2 + LIVE*1.6".')),
      [btn('Close', () => Dl.close(), 'pri')], 'min(1200px,97vw)');
  };
})(typeof window !== 'undefined' ? window : globalThis);
