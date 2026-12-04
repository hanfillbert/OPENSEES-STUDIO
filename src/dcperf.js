/* OpenSees Studio — H2: design vs nonlinear performance.
   For every frame object: the code D/C ratio of the member design (ACI 318-19 concrete beams / columns, AISC 360-16 steel
   frames — the same numbers as the Design tables, from the linear cases or the design combinations) side by side with the
   state reached in one nonlinear case (pushover / NLTHA / nonlinear static): the worst plastic-hinge level
   (A, B, IO, LS, CP, C, E — OS.Hinge.classify on the max |θp|) and, for fiber members, the peak rebar strain εs/εy and
   concrete strain εc/εcu. Each object gets an agreement category so the places where the linear design and the nonlinear
   response disagree stand out (table, 3D colour mode "Design D/C vs nonlinear status", report section). */
(function (G) {
  const OS = G.OS;
  const DP = OS.DCPerf = {};
  const RANK = ['A', 'B', 'IO', 'LS', 'CP', 'C', 'E'];
  DP.RANK = RANK;
  // agreement categories, in the order of the 3D legend (grey, blue, yellow, orange, red)
  DP.CATS = [
    ['ok', 'Consistent: D/C ≤ 1 and ≤ IO'],
    ['reserve', 'D/C > 1 but ≤ IO in the nonlinear case'],
    ['both', 'Consistent: D/C > 1 and ≥ LS'],
    ['ls', 'Mismatch: D/C ≤ 1 but reaches LS'],
    ['cp', 'Mismatch: D/C ≤ 1 but reaches CP or beyond'],
  ];
  DP.COLORS = ['#aab2bd', '#3d8bfd', '#f2c200', '#ff8c00', '#d7141e'];
  DP.category = (dc, lv) => {
    if (dc == null || !isFinite(dc) || lv == null) return -1;
    const k = RANK.indexOf(lv), nlBad = k >= RANK.indexOf('LS');
    if (dc <= 1) return !nlBad ? 0 : k >= RANK.indexOf('CP') ? 4 : 3;
    return nlBad ? 2 : 1;
  };

  // design D/C per frame object id from the existing design tables
  DP.design = (R) => {
    const DS = OS.Design, out = new Map(); if (!DS || !R) return out;
    const take = (fn, src) => {
      let t; try { t = fn(R); } catch (e) { return; }
      if (!t || !t.rows) return; const iDC = t.head.indexOf('D/C ratio'), iGov = t.head.indexOf('governing'), iSec = t.head.indexOf('Section');
      t.rows.forEach(r => { const dc = +r[iDC]; if (r[iDC] === '' || !isFinite(dc)) return; const o = out.get(r[0]); if (o && o.dc >= dc) return; out.set(r[0], { dc, src, gov: iGov >= 0 ? r[iGov] : '', sec: r[iSec] }); });
    };
    take(DS.concreteBeams, 'ACI 318-19 beam'); take(DS.concreteColumns, 'ACI 318-19 column'); take(DS.steelFrames, 'AISC 360-16');
    return out;
  };

  // nonlinear state per frame object id for one case
  DP.nonlinear = (R, r) => {
    const out = new Map(); if (!R || !r) return out;
    const frames = R.model.frames || [], byTag = new Map(frames.map(f => [f.tag, f])), sp = R.model.secPost || {};
    const get = (fid, f) => { let o = out.get(fid); if (!o) { o = { fid, kind: f.kind, sec: f.sec, tp: 0, lv: 'A', hinge: false, es: null, ec: null }; out.set(fid, o); } return o; };
    const hp = r.hingeMax || (r.snaps && r.snaps.length && r.snaps[r.snaps.length - 1].hp) || r.hinge || null;
    (R.model.hinges || []).forEach((g, i) => {
      const f = byTag.get(g.ele); if (!f || !hp) return; const o = get(f.fid, f), tp = Math.abs(hp[i] || 0), lv = OS.Hinge.classify(tp, g.ac);
      o.hinge = true; if (tp > o.tp) o.tp = tp; if (RANK.indexOf(lv) > RANK.indexOf(o.lv)) { o.lv = lv; o.at = g.end; }
    });
    // fiber members: [ε+y, ε−y, ε+z, ε−z, εs,max, εs,min] per integration point (strains), peak over the case
    Object.entries(r.fib || {}).forEach(([t, a]) => {
      const f = byTag.get(+t); if (!f || !a) return; const s = sp[f.sec] || {}; const o = get(f.fid, f);
      const ey = (s.fy || 4.2e5) / (s.Es || s.E || 2e8); let es = 0, ec = 0;
      for (let k = 0; k + 5 < a.length; k += 6) { es = Math.max(es, Math.abs(a[k + 4]), Math.abs(a[k + 5])); ec = Math.min(ec, a[k], a[k + 1], a[k + 2], a[k + 3]); }
      o.es = Math.max(o.es || 0, es / ey); if (s.mat === 'Concrete') o.ec = Math.max(o.ec || 0, -ec / (s.ecu || 0.003));
      // without hinges: yield → B, concrete at εcu → C (crushing, strength loss starts)
      if (!o.hinge) { const lv = o.ec >= 1 ? 'C' : o.es >= 1 ? 'B' : 'A'; if (RANK.indexOf(lv) > RANK.indexOf(o.lv)) o.lv = lv; }
    });
    return out;
  };

  DP.isNonlinear = (r) => !!(r && (r.hingeMax || r.snaps || r.caseType === 'Pushover' || r.caseType === 'TimeHistory' || r.caseType === 'NonlinearStatic' || r.caseType === 'Cyclic'));
  // most demanding nonlinear case (largest hinge rotation, else the first nonlinear one)
  DP.pickCase = (R) => {
    const ks = Object.keys((R && R.cases) || {}).filter(k => DP.isNonlinear(R.cases[k])); if (!ks.length) return null;
    const hm = k => Math.max(0, ...((R.cases[k].hingeMax || []).map(Math.abs)));
    return ks.sort((a, b) => hm(b) - hm(a))[0];
  };

  // per-object comparison rows
  DP.compute = (R, key) => {
    const r = R && R.cases && R.cases[key]; const des = DP.design(R), nl = DP.nonlinear(R, r), kindOf = new Map((R.model.frames || []).map(f => [f.fid, f]));
    const ids = new Set([...des.keys(), ...nl.keys()]), rows = [];
    ids.forEach(fid => {
      const d = des.get(fid), n = nl.get(fid), f = kindOf.get(fid) || {};
      const lv = n ? n.lv : (DP.isNonlinear(r) ? 'A' : null), cat = DP.category(d ? d.dc : null, lv);
      const rem = [];
      if (f.kind === 'Column' && lv && RANK.indexOf(lv) >= 1) rem.push(n && n.at === 'i' && n.hinge ? 'column hinge at the base end' : 'column yields: check strong column–weak beam');
      if (n && n.ec >= 1) rem.push('concrete reaches εcu');
      if (cat === 1) rem.push('linear check governs (force-based, elastic demand or shear) — nonlinear response stays low');
      if (cat >= 3 && f.kind !== 'Column') rem.push('expected for a ductile beam designed with R > 1 only up to LS — check the drift level of this case');
      rows.push({ fid, kind: f.kind || (n && n.kind) || '', sec: (d && d.sec) || f.sec || '', dc: d ? d.dc : null, dsrc: d ? d.src : '', gov: d ? d.gov : '', tp: n && n.hinge ? n.tp : null, lv, es: n ? n.es : null, ec: n ? n.ec : null, cat, rem });
    });
    return rows.sort((a, b) => b.cat - a.cat || (b.dc || 0) - (a.dc || 0));
  };

  DP.table = (R, key) => {
    key = key && R.cases[key] && DP.isNonlinear(R.cases[key]) ? key : DP.pickCase(R);
    const head = ['Object', 'Type', 'Section', 'Design D/C', 'Design check', 'Governing', 'Nonlinear case', 'max θp (rad)', 'Hinge / fiber level', 'εs/εy max', 'εc/εcu max', 'Agreement', 'Remarks'];
    if (!key) return { head, rows: [], note: 'Needs a nonlinear case (pushover, NLTHA or nonlinear static) in the results, and linear cases or design combinations for the design D/C.' };
    const f3 = v => v == null ? '' : +(+v).toFixed(3), f5 = v => v == null ? '' : +(+v).toFixed(5);
    const rows = DP.compute(R, key).map(o => [o.fid, o.kind, o.sec, f3(o.dc), o.dsrc || '(no design result)', o.gov, key, f5(o.tp), o.lv || '', f3(o.es), f3(o.ec), o.cat >= 0 ? DP.CATS[o.cat][1] : '—', o.rem.join('; ')]);
    return { head, rows, key,
      note: `Design D/C: governing ratio of the member design tables (ACI 318-19 = SNI 2847:2019 beams / columns, AISC 360-16 = SNI 1729:2020 steel frames) from the design combinations (or the linear cases). ` +
        `Nonlinear: case ${key}, worst state over the history — hinge level from the max |θp| against the IO / LS / CP / a / b criteria of each hinge (ASCE 41-17 starting values); fiber members without hinges: εs ≥ εy → B (yield), εc ≥ εcu → C (crushing). ` +
        'Agreement: D/C ≤ 1 with ≤ IO and D/C > 1 with ≥ LS are consistent; D/C > 1 that stays ≤ IO means the linear check is conservative for this case (e.g. shear or force-controlled checks with elastic forces); D/C ≤ 1 that reaches LS / CP is a mismatch. ' +
        'Note: a seismic design with R > 1 expects beam hinges, so LS in ductile beams under a strong case is not by itself an error — columns yielding or anything reaching CP is.' };
  };

  // every nonlinear case of the results, one block of rows per case (most demanding case first)
  DP.tableAll = (R) => {
    const first = DP.pickCase(R), ks = Object.keys((R && R.cases) || {}).filter(k => DP.isNonlinear(R.cases[k])).sort((a, b) => (b === first) - (a === first));
    if (!ks.length) return DP.table(R, null); const ts = ks.map(k => DP.table(R, k));
    return { head: ts[0].head, rows: [].concat(...ts.map(t => t.rows)), key: first, note: ts[0].note.replace(`case ${first},`, `each nonlinear case (${ks.join(', ')}),`) };
  };

  // value per frame analysis tag for the 3D colour mode: category + 0.5 (legend bands [1, 2, 3, 4]); -1 → no data
  DP.byTag = (R, key) => {
    const rows = DP.compute(R, key), cat = new Map(rows.map(o => [o.fid, o.cat])), m = new Map();
    (R.model.frames || []).forEach(f => { const c = cat.get(f.fid); if (c != null && c >= 0) m.set(f.tag, c + 0.5); });
    return m;
  };
})(window);
