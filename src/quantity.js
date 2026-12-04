/* OpenSees Studio — H5: material quantity estimate (bill of quantities for a preliminary cost estimate).
   Per object: concrete volume (beams over the clear span between column faces, columns over the full height, slabs / walls less their openings),
   formwork area, longitudinal bars (section bars × length), ties / stirrups (from the tie diameter, spacing and legs of the section),
   distributed shell bars (ρ of the shell section) and structural steel (A × L). Tables per story and element type, totals and ratios
   (rebar kg/m³ of concrete, concrete m³ and steel kg per m² of floor). Units: m, m², m³, kg. Steel and rebar density 7850 kg/m³. */
(function (G) {
  const OS = G.OS; const Q = OS.Qty = {};
  const RHO = 7850, TOL = 1e-3;
  const secOf = (m, n) => m.frameSections.find(s => s.name === n), matOf = (m, n) => m.materials.find(x => x.name === n) || {};
  const area3 = (P) => { let cx = 0, cy = 0, cz = 0; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; cx += p.y * q.z - p.z * q.y; cy += p.z * q.x - p.x * q.z; cz += p.x * q.y - p.y * q.x; } return { A: Math.hypot(cx, cy, cz) / 2, n: [cx, cy, cz] }; };
  const proj = (n) => { const a = n.map(Math.abs); return a[2] >= a[0] && a[2] >= a[1] ? p => [p.x, p.y] : a[0] >= a[1] ? p => [p.y, p.z] : p => [p.x, p.z]; };
  const inPoly = (pt, poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a[1] > pt[1]) !== (b[1] > pt[1]) && pt[0] < (b[0] - a[0]) * (pt[1] - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
  const story = (m, z) => (OS.Tables && OS.Tables.storyName) ? OS.Tables.storyName(m, z) : ((m.stories.find(s => Math.abs(s.elev - z) < 0.01) || {}).name || z.toFixed(2));

  // ties / stirrups of an RC frame section: steel volume per metre of member (m³/m) — closed hoop plus cross-ties, 135° hooks of max(6db, 75 mm) each
  Q.tiesPerM = (s) => {
    const dt = +s.tie || 0, sp = +s.sTie || 0; if (!(dt > 0)) return { v: 0, assumed: false };
    const c = +s.cover || 40, Ab = Math.PI * dt * dt / 4, hook = Math.max(6 * dt, 75), spacing = sp > 0 ? sp : 150;
    let Lset;
    if (s.shape === 'CircRC') Lset = Math.PI * ((+s.D) - 2 * c) + 2 * hook;
    else { const lx = Math.max(2, +s.legsX || 2), ly = Math.max(2, +s.legsY || 2), bc = (+s.b) - 2 * c, hc = (+s.h) - 2 * c;
      Lset = lx * hc + ly * bc + 2 * hook + ((lx - 2) + (ly - 2)) * 2 * hook; }   // legsX run along h (counted across b), legsY along b
    return { v: Lset * Ab / spacing * 1e-6, assumed: !(sp > 0), Lset, spacing };   // mm³ per mm → m³ per m
  };

  Q.compute = (m) => {
    const N = new Map(m.nodes.map(n => [n.id, n])), items = [], notes = new Set();
    const depthAt = (nid, kind, self) => Math.max(0, ...m.frames.filter(o => o !== self && o.kind === kind && (o.i === nid || o.j === nid)).map(o => secOf(m, o.sec)).filter(Boolean).map(s => +(s.h || s.D || s.d) || 0)) / 1000;
    m.frames.forEach(f => {
      const s = secOf(m, f.sec), a = N.get(f.i), b = N.get(f.j); if (!s || !a || !b) return;
      const L = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z); if (L < TOL) return;
      const mt = matOf(m, s.mat), A = OS.secProps(s).A || 0, it = { id: f.id, kind: f.kind || 'Beam', sec: s.name, story: story(m, Math.max(a.z, b.z)), L, conc: 0, form: 0, long: 0, ties: 0, shell: 0, steel: 0 };
      const rc = s.shape === 'RectRC' || s.shape === 'CircRC';
      if (rc || mt.type === 'Concrete') {
        // beams: clear span between column faces (half the column depth at each end); columns and others: full length
        const Lc = it.kind === 'Beam' ? Math.max(0.1 * L, L - depthAt(f.i, 'Column', f) / 2 - depthAt(f.j, 'Column', f) / 2) : L;
        it.conc = A * Lc;
        const B = (+s.b || 0) / 1000, H = (+s.h || 0) / 1000, D = (+s.D || 0) / 1000;
        it.form = (s.shape === 'CircRC' ? Math.PI * D : it.kind === 'Beam' ? B + 2 * H : 2 * (B + H)) * Lc;   // beam: soffit + two sides (slab not deducted)
        if (rc) { const bars = OS.rebarBars ? OS.rebarBars(s) : []; it.long = bars.reduce((x, q) => x + q[2], 0) * 1e-6 * L * RHO;   // bars run through the joints
          const t = Q.tiesPerM(s); it.ties = t.v * Lc * RHO; if (t.assumed) notes.add(`Section ${s.name}: tie spacing not given — 150 mm assumed.`); }
      } else if (mt.type === 'Steel' || OS.Design && OS.Design.steelGeo && OS.Design.steelGeo(s)) {
        const g = OS.Design && OS.Design.steelGeo ? OS.Design.steelGeo(s) : null; it.steel = (g ? g.A * 1e-6 : A) * L * RHO;
      }
      items.push(it);
    });
    // areas: openings are deducted from the slab / wall they lie in
    const holes = m.areas.filter(a => a.kind === 'Opening').map(a => { const P = a.nodes.map(id => N.get(id)).filter(Boolean); if (P.length < 3) return null; const g = area3(P);
      return { A: g.A, c: { x: P.reduce((s, p) => s + p.x, 0) / P.length, y: P.reduce((s, p) => s + p.y, 0) / P.length, z: P.reduce((s, p) => s + p.z, 0) / P.length } }; }).filter(Boolean);
    m.areas.forEach(ar => {
      if (ar.kind === 'Opening') return; const s = m.shellSections.find(x => x.name === ar.sec); if (!s) return;
      const P = ar.nodes.map(id => N.get(id)).filter(Boolean); if (P.length < 3) return;
      const g = area3(P), pj = proj(g.n), poly = P.map(pj), nn = g.n.map(v => v / (2 * g.A || 1));
      const own = holes.filter(hh => Math.abs((hh.c.x - P[0].x) * nn[0] + (hh.c.y - P[0].y) * nn[1] + (hh.c.z - P[0].z) * nn[2]) < 0.05 && inPoly(pj(hh.c), poly));
      const An = Math.max(0, g.A - own.reduce((x, hh) => x + hh.A, 0)), t = (+s.t || 0) / 1000, mt = matOf(m, s.mat), kind = ar.kind || 'Slab';
      const it = { id: ar.id, kind, sec: s.name, story: story(m, Math.max(...P.map(p => p.z))), A: An, L: 0, conc: 0, form: 0, long: 0, ties: 0, shell: 0, steel: 0 };
      if (mt.type === 'Concrete' || !mt.type) { it.conc = An * t; it.form = kind === 'Wall' ? 2 * An : An; it.shell = ((+s.rhoV || 0) + (+s.rhoH || 0)) * it.conc * RHO;
        if (!(+s.rhoV || +s.rhoH) && s.model !== 'Infill') notes.add(`Shell section ${s.name}: no reinforcement ratio (ρ) given — its bars are not counted.`); }
      items.push(it);
    });
    return { items, notes: [...notes] };
  };

  const fx = (v, n = 1) => +(+v || 0).toFixed(n);
  Q.summary = (m) => {
    const { items, notes } = Q.compute(m), g = new Map(), order = m.stories.map(s => s.name).reverse();
    items.forEach(it => { const k = it.story + '|' + it.kind; const e = g.get(k) || { story: it.story, kind: it.kind, n: 0, len: 0, area: 0, conc: 0, form: 0, long: 0, ties: 0, shell: 0, steel: 0 };
      e.n++; e.len += it.L || 0; e.area += it.A || 0; ['conc', 'form', 'long', 'ties', 'shell', 'steel'].forEach(q => { e[q] += it[q]; }); g.set(k, e); });
    const rows = [...g.values()].sort((a, b) => (order.indexOf(a.story) - order.indexOf(b.story)) || a.kind.localeCompare(b.kind));
    const tot = rows.reduce((t, e) => { ['n', 'len', 'area', 'conc', 'form', 'long', 'ties', 'shell', 'steel'].forEach(q => { t[q] = (t[q] || 0) + e[q]; }); return t; }, {});
    const floor = items.filter(it => it.kind === 'Slab' || it.kind === 'Floor' || it.kind === 'Deck').reduce((x, it) => x + (it.A || 0), 0);
    return { rows, tot, floor, notes };
  };

  Q.NOTE = 'Quantity estimate from the model geometry and the section data (no waste, laps or connection material: add your own allowances). Beams over the clear span between column faces, columns over the full height, slabs and walls less their openings; ' +
        'overlaps of beams with slabs and walls are not deducted. Longitudinal bars = section bars × member length; ties / stirrups from the tie diameter, spacing and legs of the section (closed hoop + cross-ties, 135° hooks of max(6db, 75 mm)), spacing uniform over the clear length; ' +
        'wall / slab bars from ρV + ρH of the shell section. Formwork: beam soffit and sides, column perimeter, slab soffit, both wall faces. Steel and rebar 7850 kg/m³. Floor area = slab areas.';
  Q.table = (m) => {
    const S = Q.summary(m), rb = e => e.long + e.ties + e.shell;
    const line = e => [e.story, e.kind, e.n, fx(e.len, 2), fx(e.area, 2), fx(e.conc, 3), fx(e.form, 2), fx(e.long, 0), fx(e.ties, 0), fx(e.shell, 0), fx(rb(e), 0), e.conc > 0 ? fx(rb(e) / e.conc, 0) : '', fx(e.steel, 0)];
    const rows = S.rows.map(line); rows.push(line(Object.assign({ story: 'TOTAL', kind: '' }, S.tot)));
    if (S.floor > 0) rows.push(['Per m² of floor', `floor area ${fx(S.floor, 1)} m²`, '', '', '', fx(S.tot.conc / S.floor, 3), fx(S.tot.form / S.floor, 2), '', '', '', fx(rb(S.tot) / S.floor, 1), '', fx(S.tot.steel / S.floor, 1)]);
    return { head: ['Story', 'Element type', 'Count', 'Length (m)', 'Net area (m²)', 'Concrete (m³)', 'Formwork (m²)', 'Longitudinal bars (kg)', 'Ties / stirrups (kg)', 'Wall / slab bars (kg)', 'Total rebar (kg)', 'Rebar ratio (kg/m³)', 'Structural steel (kg)'], rows,
      note: Q.NOTE + (S.notes.length ? ' ' + S.notes.join(' ') : '') };
  };

  Q.dialog = () => {
    const App = OS.App, m = App.M, h = OS.h, D = OS.Dlg, S = Q.summary(m), t = S.tot, rb = t.long + t.ties + t.shell;
    const card = (lab, val, unit) => h('div', { style: { flex: '1 1 150px', border: '1px solid var(--line)', borderRadius: '6px', padding: '8px 10px' } }, h('div', { class: 'small muted' }, lab), h('div', { style: { fontSize: '20px', fontWeight: '600' } }, val), h('div', { class: 'small muted' }, unit));
    const box = h('div', {}, h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '8px' } },
      card('Concrete', fx(t.conc, 1).toLocaleString(), 'm³'), card('Reinforcement', (rb / 1000).toFixed(2), `tonnes (${t.conc > 0 ? fx(rb / t.conc, 0) : '–'} kg/m³)`), card('Structural steel', (t.steel / 1000).toFixed(2), 'tonnes'),
      card('Formwork', fx(t.form, 0).toLocaleString(), 'm²'), S.floor > 0 ? card('Floor area', fx(S.floor, 0).toLocaleString(), `m² · ${fx(t.conc / S.floor, 3)} m³/m² concrete`) : null),
      S.notes.length ? h('div', { class: 'note', style: { marginTop: '8px' } }, ...S.notes.map(x => h('div', { class: 'small' }, '⚠ ' + x))) : null,
      h('div', { class: 'small muted', style: { marginTop: '8px' } }, 'Per story and element type in the table (Excel export there). ' + Q.NOTE));
    D.open('Material Quantity Estimate', box, [h('button', { class: 'btn', onclick: () => { D.close(); OS.Tables.view(['Quantity estimate by story and element type']); } }, 'Show table'), h('button', { class: 'btn pri', onclick: () => D.close() }, 'Close')], '760px');
  };

  if (OS.Tables && OS.Tables.add) OS.Tables.add('Model', 'Miscellaneous Data', 'Quantity estimate by story and element type', ({ m }) => Q.table(m), { story: (r, st) => r[0] === st });
})(typeof window !== 'undefined' ? window : globalThis);
