/* OpenSees Studio — H3: capacity design check per beam–column joint, with proposed fixes.
   RC (ACI 318-19, identical to SNI 2847:2019): strong column – weak beam ΣMnc ≥ 1.2ΣMnb (§18.7.3.2) and joint shear (§18.8, DS.jointShear).
   Steel SMF (AISC 341-16, identical to SNI 7860:2020): strong column – weak beam ΣM*pc / ΣM*pb > 1.0 (§E3.4a, Eq. E3-1) and the panel zone (§E3.6e)
   with AISC 360-16 §J10.6 (Eq. J10-11 / J10-12, φv = 1.0 per §E3.6e) and the individual thickness t ≥ (dz + wz)/90 (§E3.6e(2)).
   Units: N, mm inside; kN, kNm in the output. Column axial loads come from the analysis results (design combinations) when they are loaded. */
(function (G) {
  const OS = G.OS; const C = OS.Cap = {};
  const TOL = 1e-3, PLATES = [6, 8, 10, 12, 16, 20, 25, 32, 40];
  const P = (m, id) => m.nodes.find(n => n.id === id), xyz = n => [n.x, n.y, n.z];
  const secOf = (m, n) => m.frameSections.find(s => s.name === n), matOf = (m, n) => m.materials.find(x => x.name === n) || {};
  const dirOf = (a, b) => Math.abs(b.x - a.x) >= Math.abs(b.y - a.y) ? 'X' : 'Y';
  const colAxis = (m, f, dir) => { const ax = OS.frameAxes(xyz(P(m, f.i)), xyz(P(m, f.j)), f.kind, f.angle), y = ax.y; return Math.abs(dir === 'X' ? y[0] : y[1]) > 0.7 ? 'z' : 'y'; };
  const released = (f, nid) => { const r = (f.rel || {})[f.i === nid ? 'i' : 'j'] || []; return !!r[2]; };   // M3 released at that end (pinned beam)

  // column axial loads (kN, + compression) from the results: [min, max] over the design sets
  C.axial = (R, fid) => {
    if (!R || !R.model) return null; const DS = OS.Design, els = DS.byObject(R).get(fid); if (!els) return null;
    const dem = DS.steelDemand(els, DS.loadSets(R).sets, R.nst || 3); if (!dem.length) return null;
    const N = [].concat(...dem.map(d => d.N)); return [Math.min(...N.map(v => -v)), Math.max(...N.map(v => -v))];
  };

  // lightest rolled I-shape with Zx ≥ Zreq (and tw ≥ twReq): Indonesian WF/H list first, then AISC W
  C.lighterColumn = (Zreq, twReq = 0, dMin = 0) => {
    const DS = OS.Design, cands = [];
    ((OS.DB && OS.DB.profiles) || []).forEach(p => cands.push({ name: p.name, d: p.d, bf: p.bf, tw: p.tw, tf: p.tf, kgm: p.kgm }));
    ((OS.AISC && OS.AISC.W) || []).forEach(r => cands.push({ name: r[0], d: r[1], bf: r[2], tw: r[3], tf: r[4], kgm: r[6] }));
    const ok = cands.filter(c => c.d >= dMin && c.tw >= twReq && DS.steelGeo({ shape: 'ISteel', d: c.d, bf: c.bf, tw: c.tw, tf: c.tf }).Zx >= Zreq).sort((a, b) => a.kgm - b.kgm);
    return ok[0] || null;
  };

  // ---------- steel joint (pure calculation, also used by the hand-calculation test) ----------
  // o: { col: {g, Fy, Puc (kN) of the column below}, colA: {g, Fy, Puc} | null (column above), strong (beams bend the column about its strong axis),
  //      beams: [{ Mpr (kNm), Vu (kN), Sh (mm), g (beam geometry) }], lcA, lcB (m) }
  C.steelJoint = (o) => {
    const cols = [o.col, o.colA].filter(Boolean), dc = o.col.g.d;
    const Mpc = c => (o.strong ? c.g.Zx : c.g.Zy) * Math.max(0, c.Fy - c.Puc * 1e3 / c.g.A) / 1e6;          // Eq. E3-1 term Zc(Fyc − Puc/Ag), kNm
    const sMpc = cols.reduce((a, c) => a + Mpc(c), 0), sMpb = o.beams.reduce((a, b) => a + b.Mpr + b.Vu * (b.Sh + dc / 2) / 1e3, 0);
    const scwb = { sMpc, sMpb, ratio: sMpb > 0 ? sMpc / sMpb : Infinity, checked: !!o.colA };
    scwb.ok = !scwb.checked || scwb.ratio > 1.0;
    scwb.Zreq = scwb.ok ? 0 : sMpb * 1e6 / cols.reduce((a, c) => a + Math.max(1, c.Fy - c.Puc * 1e3 / c.g.A), 0);   // same Z for all columns at the joint
    let pz = null;
    if (o.strong && o.col.g.type === 'I') {
      const g = o.col.g, Fy = o.col.Fy, db = Math.max(...o.beams.map(b => b.g.d)), tfb = Math.max(...o.beams.map(b => b.g.tf));
      const sMf = o.beams.reduce((a, b) => a + b.Mpr + b.Vu * b.Sh / 1e3, 0);                    // moments at the column faces (kNm)
      const lc = o.colA ? (o.lcA + o.lcB) / 2 : o.lcB / 2, Vc = lc > 0 ? sMb(o, dc) / lc : 0;
      const Ru = sMf * 1e3 / (db - tfb) - Vc;                                                      // kN
      const Py = Fy * g.A / 1e3, Pr = Math.max(0, o.col.Puc), f = Pr <= 0.75 * Py ? 1 : Math.max(0, 1.9 - 1.2 * Pr / Py);
      const flg = 1.8 * Fy * g.bf * g.tf * g.tf / db;                                              // 0.6Fy·dc·tw·3bcf·tcf²/(db·dc·tw) in N
      const phiRn = 1.0 * f * (0.6 * Fy * dc * g.tw + flg) / 1e3;                                  // kN, Eq. J10-11 / J10-12, φv = 1.0
      const tReq = Ru > phiRn ? (Ru * 1e3 / f - flg) / (0.6 * Fy * dc) : g.tw, tp = Ru > phiRn ? (PLATES.find(t => t >= tReq - g.tw) || Math.ceil(tReq - g.tw)) : 0;
      const dz = db - 2 * tfb, wz = dc - 2 * g.tf, tMin = (dz + wz) / 90;
      pz = { db, sMf, Vc, Ru, Py, Pr, f, phiRn, ratio: phiRn > 0 ? Ru / phiRn : Infinity, tReq, tp, tMin, twOk: g.tw >= tMin, tpOk: !tp || tp >= tMin };
      pz.ok = pz.ratio <= 1 && pz.twOk;
    }
    return { scwb, pz };
  };
  const sMb = (o, dc) => o.beams.reduce((a, b) => a + b.Mpr + b.Vu * (b.Sh + dc / 2) / 1e3, 0);

  // ---------- all joints of the model ----------
  C.check = (m, R) => {
    const DS = OS.Design, out = [], sys = { rc: DS.rcSys(m), steel: DS.steelSys(m) }, gfac = R && R.model ? DS.gravitySets(R) : [];
    const gravV = (fid) => { if (!R || !R.model) return 0; const els = DS.byObject(R).get(fid) || []; let v = 0; els.forEach(e => { const g = DS.gravV(R, gfac, e.tag, R.nst || 3); if (g) v = Math.max(v, ...g.map(Math.abs)); }); return v; };
    m.nodes.forEach(nd => {
      const at = m.frames.filter(f => f.i === nd.id || f.j === nd.id), other = f => P(m, f.i === nd.id ? f.j : f.i);
      const below = at.find(f => f.kind === 'Column' && other(f) && other(f).z < nd.z - TOL), above = at.find(f => f.kind === 'Column' && other(f) && other(f).z > nd.z + TOL);
      if (!below) return; const cs = secOf(m, below.sec); if (!cs) return;
      const beams = at.filter(f => f.kind === 'Beam' && !released(f, nd.id)).map(f => ({ f, o: other(f), s: secOf(m, f.sec) })).filter(q => q.o && q.s && Math.abs(q.o.z - nd.z) < 0.05);
      if (!beams.length) return;
      const lcB = Math.abs(nd.z - other(below).z), lcA = above ? Math.abs(other(above).z - nd.z) : 0, story = (m.stories.find(s => Math.abs(s.elev - nd.z) < 0.01) || {}).name || '';
      const csA = above ? secOf(m, above.sec) : null;
      ['X', 'Y'].forEach(d => {
        const bs = beams.filter(q => dirOf(nd, q.o) === d); if (!bs.length) return;
        const ax = colAxis(m, below, d), ids = [nd.id, below.id].concat(above ? [above.id] : [], bs.map(q => q.f.id));
        const row = { node: nd.id, x: nd.x, y: nd.y, z: nd.z, story, dir: d, ids, beams: bs.map(q => q.f.id), col: below.id, colA: above ? above.id : null, fixes: [] };
        if (cs.shape === 'RectRC' && bs.every(q => q.s.shape === 'RectRC')) {
          row.kind = 'RC'; row.sys = sys.rc;
          const fc = +matOf(m, cs.mat).fc || 30, fy = +matOf(m, cs.rebarMat).fy || 420;
          const mnc = (f, s) => { if (!s || s.shape !== 'RectRC') return 0; const fcc = +matOf(m, s.mat).fc || fc, fyc = +matOf(m, s.rebarMat).fy || fy, pu = C.axial(R, f.id) || [0, 0], a = colAxis(m, f, d);
            return Math.min(DS.aciPM(s, fcc, fyc, a, pu[0]).Mn, DS.aciPM(s, fcc, fyc, a, pu[1]).Mn); };
          const bm = bs.map(q => { const fyb = +matOf(m, q.s.rebarMat).fy || 420, fcb = +matOf(m, q.s.mat).fc || fc, c = DS.beamCheck(q.s, fcb, fyb, { Mpos: 0, Mneg: 0, Vu: 0, Tu: 0, Vg: 0 }, { L: 1000, hcI: 0, hcJ: 0 });
            return { side: Math.sign(d === 'X' ? q.o.x - nd.x : q.o.y - nd.y), b: +q.s.b, AsT: c.AsT, AsB: c.AsB, d: c.d, fy: fyb, db: +q.s.dia || 0, neg: DS.mn(c.AsT, +q.s.b, c.d, fcb, fyb), pos: DS.mn(c.AsB, +q.s.b, c.d, fcb, fyb) }; });
          // ΣMnb for sway in the worse sense: the beam on one side hogging, on the other side sagging
          const sense = sg => bm.reduce((a, b) => a + (b.side === sg ? b.neg : b.pos), 0), sMnb = Math.max(sense(1), sense(-1));
          const mB = mnc(below, cs), mA = above ? mnc(above, csA) : 0, sMnc = mB + mA;
          row.scwb = { sMnc, sMnb, ratio: sMnb > 0 ? sMnc / sMnb : Infinity, lim: 1.2, checked: !!above, applies: row.sys === 'SMF' };
          row.scwb.ok = !row.scwb.checked || !row.scwb.applies || row.scwb.ratio >= 1.2;
          if (!row.scwb.ok) row.fixes.push(`Strong column – weak beam: ΣMnc = ${sMnc.toFixed(0)} kNm < 1.2ΣMnb = ${(1.2 * sMnb).toFixed(0)} kNm. Each column needs Mnc ≥ ${(1.2 * sMnb / 2).toFixed(0)} kNm about this axis: add column bars or enlarge the column (Design › Auto Design does this), or reduce the beam top / bottom bars.`);
          // joint shear §18.8 (only for SMF), with the same rules as the joint design table
          if (row.sys === 'SMF') {
            const hAlongX = colAxis(m, below, 'X') === 'z', dimAlong = dd => (dd === 'X') === hAlongX ? [+cs.h, +cs.b] : [+cs.b, +cs.h], [hc, bc] = dimAlong(d), tr = d === 'X' ? 'Y' : 'X';
            const sides = (dd, wide) => new Set(beams.filter(q => dirOf(nd, q.o) === dd && q.s.shape === 'RectRC' && (!wide || +q.s.b >= 0.75 * dimAlong(dd === 'X' ? 'Y' : 'X')[0])).map(q => Math.sign(dd === 'X' ? q.o.x - nd.x : q.o.y - nd.y))).size;
            const o = { bc, hc, fc, beams: bm, continuous: !!above, beamCont: sides(d, false) === 2, confined: sides(tr, true) === 2, lcA, lcB };
            const j = DS.jointShear(o); row.joint = j;
            if (j.ratio > 1) { // proposed column size (both sides +50 mm until it passes) and the f′c that would make the present size pass
              let b2 = bc, h2 = hc, k = 0; while (k++ < 40 && DS.jointShear(Object.assign({}, o, { bc: b2, hc: h2 })).ratio > 1) { b2 += 50; h2 += 50; }
              const fcReq = Math.pow(j.Vj * 1e3 / (0.85 * j.gam * j.Aj), 2);
              row.fixes.push(`Joint shear: Vj = ${j.Vj.toFixed(0)} kN > φVn = ${j.phiVn.toFixed(0)} kN. Enlarge the column to about ${Math.round(b2)} × ${Math.round(h2)} mm (b × h in this direction), or use f′c ≥ ${Math.ceil(fcReq)} MPa, or reduce the beam bars.`);
            }
            if (!j.okDev) row.fixes.push(`Column depth hc = ${hc} mm < 20·db = ${j.hcMin} mm of the beam bars (§18.8.2.3): use smaller beam bars or a deeper column.`);
          }
        } else if (DS.steelGeo(cs) && bs.every(q => DS.steelGeo(q.s) && DS.steelGeo(q.s).type === 'I')) {
          row.kind = 'Steel'; row.sys = sys.steel;
          const colObj = (f, s) => { const pu = C.axial(R, f.id); return { g: DS.steelGeo(s), Fy: +matOf(m, s.mat).fy || 250, Puc: pu ? Math.max(0, pu[1]) : 0 }; };
          const gC = DS.steelGeo(cs), dc = gC.d || gC.D || 0;
          const bm = bs.map(q => { const mt = matOf(m, q.s.mat), g = DS.steelGeo(q.s), mi = DS.memberInfo(q.f.id), Lmm = mi.L || 0, hc = 0.5 * ((mi.hcI || 0) + (mi.hcJ || 0)), Vg = gravV(q.f.id);
            if (q.s.conn && q.s.conn !== 'none') { const c = DS.steelConnection(q.s, mt, Lmm, hc, Vg); if (c) return { g, Mpr: c.Mpr, Vu: c.Vu, Sh: c.Sh, conn: q.s.conn }; }
            const Fy = +mt.fy || 250, Ry = +mt.Ry || (Fy <= 250 ? 1.5 : 1.1), Mpr = 1.1 * Ry * Fy * g.Zx / 1e6, Lh = Math.max(1, Lmm - hc); // AISC 341 User Note: 1.1RyFyZ, hinge at the face
            return { g, Mpr, Vu: 2 * Mpr * 1e3 / Lh + Vg, Sh: 0, conn: 'not defined' }; });
          const r = C.steelJoint({ col: colObj(below, cs), colA: above && csA && DS.steelGeo(csA) ? colObj(above, csA) : null, strong: ax === 'z', beams: bm, lcA, lcB });
          row.scwb = Object.assign(r.scwb, { lim: 1.0, applies: row.sys === 'SMF' }); row.scwb.ok = !row.scwb.checked || !row.scwb.applies || row.scwb.ratio > 1.0; row.pz = r.pz; row.conn = [...new Set(bm.map(b => b.conn))].join(', ');
          if (r.pz && row.sys !== 'SMF') r.pz.applies = false; else if (r.pz) r.pz.applies = true;
          if (!row.scwb.ok) { const sug = gC.type === 'I' ? C.lighterColumn(row.scwb.Zreq, 0, 0) : null;
            row.fixes.push(`Strong column – weak beam: ΣM*pc / ΣM*pb = ${row.scwb.ratio.toFixed(2)} ≤ 1.0. The columns need Z ≥ ${(row.scwb.Zreq / 1e3).toFixed(0)} ×10³ mm³ about this axis${sug ? ` — lightest rolled shape: ${sug.name} (${sug.kgm} kg/m)` : ''}, or use a smaller beam / an RBS connection.`); }
          if (r.pz && r.pz.applies && r.pz.ratio > 1) { const sug = C.lighterColumn(gC.Zx, r.pz.tReq, 0);
            row.fixes.push(r.pz.tp > 40 ? `Panel zone: Ru = ${r.pz.Ru.toFixed(0)} kN > φRn = ${r.pz.phiRn.toFixed(0)} kN — the web would need ${r.pz.tReq.toFixed(0)} mm, too much for a doubler plate: use a heavier / deeper column${sug ? ` (e.g. ${sug.name})` : ''} or a lighter beam.`
              : `Panel zone: Ru = ${r.pz.Ru.toFixed(0)} kN > φRn = ${r.pz.phiRn.toFixed(0)} kN. Add a doubler plate tp = ${r.pz.tp} mm (web + plate ≥ ${r.pz.tReq.toFixed(1)} mm, same steel grade), or use a column with tw ≥ ${r.pz.tReq.toFixed(1)} mm${sug ? ` (e.g. ${sug.name})` : ''}.`); }
          if (r.pz && r.pz.applies && !r.pz.twOk) row.fixes.push(`Panel zone thickness: tw = ${gC.tw} mm < (dz + wz)/90 = ${r.pz.tMin.toFixed(1)} mm (§E3.6e(2)): a thicker web or a doubler plate plug-welded to the web is needed.`);
          if (r.pz && r.pz.tp && !r.pz.tpOk) row.fixes.push(`Doubler plate ${r.pz.tp} mm < (dz + wz)/90 = ${r.pz.tMin.toFixed(1)} mm: use tp ≥ ${Math.ceil(r.pz.tMin)} mm or plug-weld it to the web.`);
        } else return;
        row.ok = !row.fixes.length; out.push(row);
      });
    });
    return out;
  };

  // ---------- table (Design › Capacity design) ----------
  const fx = (v, n = 2) => v == null || !isFinite(v) ? '' : (+v).toFixed(n);
  C.table = (m, R) => {
    const rows = C.check(m, R).map(r => [r.node, r.x, r.y, r.z, r.story, r.dir, r.kind, r.sys, r.beams.join(', '),
      r.scwb ? (r.scwb.checked ? fx(r.kind === 'RC' ? r.scwb.sMnc : r.scwb.sMpc, 0) : '') : '', r.scwb ? fx(r.kind === 'RC' ? r.scwb.sMnb : r.scwb.sMpb, 0) : '',
      r.scwb ? (r.scwb.checked ? fx(r.scwb.ratio) + (r.kind === 'RC' ? ' ≥ 1.2' : ' > 1.0') : 'top joint') : '',
      r.joint ? fx(r.joint.ratio) : r.pz ? fx(r.pz.ratio) : '', r.pz && r.pz.tp ? r.pz.tp : '', r.ok ? 'OK' : 'NOT OK', r.fixes.join(' ')]);
    return { head: ['Joint', 'X (m)', 'Y (m)', 'Z (m)', 'Story', 'Direction', 'Type', 'System', 'Beams', 'ΣMnc / ΣM*pc (kNm)', 'ΣMnb / ΣM*pb (kNm)', 'SCWB ratio', 'Joint shear Vj/φVn or panel zone Ru/φRn', 'Doubler plate (mm)', 'Check', 'Proposed fix'], rows,
      note: 'RC — ACI 318-19 (identical to SNI 2847:2019): ΣMnc ≥ 1.2ΣMnb (§18.7.3.2) with Mnc at the axial loads of the design combinations giving the lowest Mn (P = 0 without results) and Mnb from the provided top / bottom bars for the worse sway sense; joint shear §18.8 as in the joint design table (SMF only). ' +
        'Steel — AISC 341-16 (identical to SNI 7860:2020), SMF: ΣM*pc / ΣM*pb > 1.0 (Eq. E3-1), M*pc = Zc(Fyc − Puc/Ag) with the largest compression of the design combinations, M*pb = Σ(Mpr + Vu(Sh + dc/2)); Mpr, Vu, Sh from the AISC 358 connection of the beam section, otherwise 1.1RyFyZb with the hinge at the column face (User Note to §E3.4a). ' +
        'Panel zone §E3.6e: Ru = ΣMf/(db − tfb) − Vc with Mf = Mpr + Vu·Sh at the column faces and Vc = ΣM*pb / lc (inflection points at column mid-height — a simplification), φvRn = 1.0 × 0.60Fy·dc·tw(1 + 3bcf·tcf²/(db·dc·tw)) (AISC 360-16 Eq. J10-11, × (1.9 − 1.2Pr/Py) above 0.75Py, Eq. J10-12); thickness t ≥ (dz + wz)/90 (§E3.6e(2)). ' +
        'Doubler plates are rounded up to 6 / 8 / 10 / 12 / 16 / 20 / 25 / 32 / 40 mm and assumed of the column steel. Top joints (no column above) are not checked for SCWB. Not checked: slab bars in ΣMnb, eccentric beams, continuity plates, welds.' };
  };

  // ---------- dialog: failures first, with Go to and the proposed fix ----------
  C.dialog = () => {
    const App = OS.App, m = App.M, R = App.R, h = OS.h, D = OS.Dlg; let rows;
    try { rows = C.check(m, R); } catch (e) { return OS.say('Capacity design check failed: ' + e.message); }
    const bad = rows.filter(r => !r.ok), box = h('div');
    box.append(h('div', { class: bad.length ? 'note' : 'okbox' }, `${rows.length} joint direction(s) checked (${rows.filter(r => r.kind === 'RC').length} RC, ${rows.filter(r => r.kind === 'Steel').length} steel) — ${bad.length ? bad.length + ' need attention' : 'all OK'}.` +
      (R && R.model ? '' : ' No analysis results loaded: column axial loads taken as 0 and beam gravity shear as 0.')));
    bad.slice(0, 60).forEach(r => box.append(h('div', { style: { borderBottom: '1px solid #e3e7ee', padding: '6px 0' } },
      h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center' } }, OS.Diag.goBtn(r.ids), h('b', {}, `${r.kind} joint ${r.node} — ${r.story || 'z = ' + r.z.toFixed(2) + ' m'}, ${OS.Diag.where(m, r.node).text.replace(/^Joint \S+ at [^,]+, /, '')}, beams in ${r.dir}`)),
      h('ul', { style: { margin: '4px 0 0 18px' } }, ...r.fixes.map(t => h('li', { class: 'small' }, t))))));
    if (bad.length > 60) box.append(h('div', { class: 'small muted' }, `… ${bad.length - 60} more in the table.`));
    box.append(h('div', { class: 'small muted', style: { marginTop: '8px' } }, C.table(m, R).note));
    D.open('Capacity Design Check (strong column – weak beam, joints, panel zones)', box,
      [h('button', { class: 'btn', onclick: () => { D.close(); OS.Tables.view(['Capacity design check per joint (SCWB, joint shear, panel zone)']); } }, 'Show table'), h('button', { class: 'btn pri', onclick: () => D.close() }, 'Close')], '860px');
  };

  if (OS.Tables && OS.Tables.add) OS.Tables.add('Design', 'Capacity Design', 'Capacity design check per joint (SCWB, joint shear, panel zone)', ({ R, m }) => C.table(m, R), { needsR: false, idCol: 0, story: (r, st) => r[4] === st });
})(typeof window !== 'undefined' ? window : globalThis);
