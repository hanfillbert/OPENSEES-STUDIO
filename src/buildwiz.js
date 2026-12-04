/* OpenSees Studio — D9: quick building wizard. Grid (spans may differ), stories, concrete / rebar grade, column sizes for the
   lower and upper stories, beams, slab, walls, SNI 1727 live load by occupancy, super dead and facade loads, and SNI 1726 seismic
   data (SS, S1, site class, risk category, structural system) → a complete model with spectrum, cases and combinations.
   File › New Building Wizard…  Units: m, mm (section sizes), kN, kN/m², MPa. */
(function (G) {
  const OS = G.OS;
  const BW = OS.BuildWiz = {};
  // SNI 1727:2020 Table 4.3-1 (identical to ASCE 7-16 Table 4.3-1), uniform live loads in kN/m² — verify against the code edition used
  BW.occupancy = [
    ['Office', 2.40], ['Residential (rooms, corridors)', 1.92], ['Classroom', 1.92], ['Hospital patient rooms', 1.92],
    ['Corridors above first floor (office / school)', 3.83], ['Assembly, fixed seats', 2.87], ['Lobbies / assembly, movable seats', 4.79],
    ['Storage, light', 6.00], ['Parking, passenger vehicles', 1.92]];
  BW.roofLive = 0.96; // ordinary flat roof, SNI 1727:2020 Table 4.3-1 (verify)
  // importance factor Ie per risk category, SNI 1726:2019 Table 4 (identical to ASCE 7-16 Table 1.5-2)
  BW.Ie = { I: 1.0, II: 1.0, III: 1.25, IV: 1.5 };
  BW.defaults = () => ({ name: 'Building1', xSpans: '6, 6, 6', ySpans: '6, 6', ns: 5, h1: 4, h: 3.5, fc: 30, fy: 420,
    colLow: '500x500', colUp: '400x400', nLow: 2, beam: '300x550', slabT: 120, walls: 'none', wallT: 250, base: 'Fixed', colBehavior: 'Fiber',
    occ: 'Office', sidl: 1.5, facade: 7, roof: 'ya', SS: 0.8, S1: 0.35, cls: 'SD', risk: 'II', system: 'RC-SMF', TL: 6 });
  const spans = s => String(s).split(/[,;\s]+/).map(Number).filter(v => v > 0);
  const dims = s => { const m = String(s).match(/(\d+(?:\.\d+)?)\s*[x×*]\s*(\d+(?:\.\d+)?)/i); return m ? [+m[1], +m[2]] : null; };

  BW.build = (o) => {
    o = Object.assign(BW.defaults(), o); const rep = [], xs = spans(o.xSpans), ys = spans(o.ySpans);
    if (!xs.length || !ys.length) throw new Error('Enter the bay widths in X and Y, e.g. "6, 6, 8".');
    const ns = Math.max(1, o.ns | 0), cL = dims(o.colLow), cU = dims(o.colUp) || cL, bm = dims(o.beam);
    if (!cL || !bm) throw new Error('Section sizes as b x h in mm, e.g. 400x400.');
    // template on a unit grid, then map grid indices to the real cumulative coordinates
    const M = OS.templateModel({ name: o.name, nx: xs.length, ny: ys.length, dx: 1, dy: 1, ns, h1: +o.h1, h: +o.h, slab: 'Slab120', walls: o.walls, base: o.base });
    const cum = a => a.reduce((r, v) => (r.push(+(r[r.length - 1] + v).toFixed(4)), r), [0]), X = cum(xs), Y = cum(ys);
    M.nodes.forEach(n => { n.x = X[Math.round(n.x)]; n.y = Y[Math.round(n.y)]; });
    M.grids.x.forEach((g, i) => { g.c = X[i]; }); M.grids.y.forEach((g, i) => { g.c = Y[i]; });
    // materials
    const cName = 'fc' + o.fc, rName = 'BJTS' + o.fy, conc = OS.DB.makeMaterial({ name: cName, type: 'Concrete', fc: +o.fc }), reb = OS.DB.makeMaterial({ name: rName, type: 'Rebar', fy: +o.fy, fu: Math.round(1.25 * o.fy) });
    M.materials = M.materials.filter(m => m.name !== cName && m.name !== rName).concat([conc, reb]);
    const remat = s => { if (s.mat === 'fc30') s.mat = cName; if (s.rebarMat) s.rebarMat = rName; };
    // sections (copies of the template RC sections with the sizes asked for)
    const K = M.frameSections.find(s => s.name === 'K400x400'), B = M.frameSections.find(s => s.name === 'B300x500');
    const mk = (base, nm, b, h, extra) => { let s = M.frameSections.find(x => x.name === nm); if (!s) { s = Object.assign(OS.clone(base), { name: nm, b, h }, extra || {}); M.frameSections.push(s); } remat(s); return s; };
    const kL = mk(K, `K${cL[0]}x${cL[1]}`, cL[0], cL[1], { behavior: o.colBehavior }), kU = mk(K, `K${cU[0]}x${cU[1]}`, cU[0], cU[1], { behavior: o.colBehavior }), bb = mk(B, `B${bm[0]}x${bm[1]}`, bm[0], bm[1]);
    const S1 = M.shellSections.find(s => s.name === 'Slab120'), slab = Object.assign(OS.clone(S1), { name: 'Slab' + o.slabT, t: +o.slabT }); remat(slab);
    M.shellSections = M.shellSections.filter(s => s.name !== slab.name).concat([slab]); M.shellSections.forEach(remat);
    const wall = M.shellSections.find(s => s.name === 'Wall250'); if (wall) wall.t = +o.wallT;
    const zSplit = (M.stories[Math.min(ns, Math.max(0, o.nLow | 0))] || { elev: 0 }).elev;
    M.frames.forEach(f => { const zt = Math.max(OS.nodeById(M, f.i).z, OS.nodeById(M, f.j).z);
      if (f.kind === 'Column') f.sec = zt <= zSplit + 1e-6 ? kL.name : kU.name; else if (f.kind === 'Beam') f.sec = bb.name; });
    M.areas.forEach(a => { if (a.kind === 'Slab') a.sec = slab.name; });
    M.frameSections.forEach(remat); M.materials = M.materials.filter(m => m.name !== 'fc30' || M.frameSections.concat(M.shellSections).some(s => s.mat === 'fc30'));
    // loads: SIDL and live per occupancy on slabs, roof live on the top slab, facade line load on the perimeter beams
    const LL = (BW.occupancy.find(x => x[0] === o.occ) || BW.occupancy[0])[1], top = M.stories[M.stories.length - 1].elev;
    if (o.roof === 'ya' && !M.patterns.some(p => p.name === 'Lr')) { M.patterns.push({ name: 'Lr', type: 'RoofLive', sw: 0 }); M.cases.splice(3, 0, { name: 'LROOF', type: 'LinearStatic', loads: [{ pat: 'Lr', sf: 1 }] }); }
    const isRoof = a => a.nodes.every(id => Math.abs(OS.nodeById(M, id).z - top) < 1e-6);
    M.loads.area = []; M.areas.filter(a => a.kind === 'Slab').forEach(a => { M.loads.area.push({ area: a.id, pat: 'SIDL', q: +o.sidl });
      if (o.roof === 'ya' && isRoof(a)) M.loads.area.push({ area: a.id, pat: 'Lr', q: BW.roofLive }); else M.loads.area.push({ area: a.id, pat: 'Live', q: LL }); });
    M.loads.frame.forEach(l => { if (l.pat === 'SIDL') l.w = +o.facade; }); M.loads.frame = M.loads.frame.filter(l => l.w > 0);
    // seismic: site spectrum, Ie, system factors, RS cases and the SNI combinations
    const r = OS.siteSpectrum(o.cls, +o.SS, +o.S1, o.risk); if (r.siteSpecific) throw new Error(r.note);
    const fn = M.functions.find(f => f.type === 'RS'), sp = OS.sniSpectrum(r.SDS, r.SD1, +o.TL || 6);
    Object.assign(fn, { SDS: +r.SDS.toFixed(4), SD1: +r.SD1.toFixed(4), TL: +o.TL || 6, T: sp.T, Sa: sp.Sa, site: { SS: +o.SS, S1: +o.S1, cls: o.cls, risk: o.risk, TL: +o.TL || 6 } });
    const sy = OS.ComboGen && OS.ComboGen.system(o.system), Ie = BW.Ie[o.risk] || 1;
    M.settings = M.settings || {};
    if (sy && OS.ComboGen) { M.combos = []; OS.ComboGen.apply(M, { system: o.system, R: sy[4], Omega0: sy[5], Cd: sy[6], Ie, SDS: +r.SDS.toFixed(4), SD1: +r.SD1.toFixed(4), setRS: true }, null, true); }
    M.settings.seismic = Object.assign(M.settings.seismic || {}, { S1: +o.S1, site: o.cls, KDS: r.KDS, risk: o.risk });
    r.flags.forEach(x => rep.push(x));
    const area = X[X.length - 1] * Y[Y.length - 1];
    rep.unshift(`${xs.length}×${ys.length} bays (${X[X.length - 1]} × ${Y[Y.length - 1]} m), ${ns} stories, H = ${top} m, plan area ${area.toFixed(1)} m² per floor.`,
      `SDS = ${r.SDS.toFixed(3)} g, SD1 = ${r.SD1.toFixed(3)} g, KDS ${r.KDS}, Ie = ${Ie}${sy ? `, R = ${sy[4]}, Ω0 = ${sy[5]}, Cd = ${sy[6]}` : ''}.`,
      `Live ${LL} kN/m² (${o.occ})${o.roof === 'ya' ? `, roof ${BW.roofLive} kN/m²` : ''}, SIDL ${o.sidl} kN/m², facade ${o.facade} kN/m (SNI 1727 values — verify).`);
    rep.push('Rebar layouts are the template defaults: run Design › Auto-Design or set them before a nonlinear analysis.');
    return { M, report: rep, site: r };
  };

  BW.dialog = () => {
    const D = OS.Dlg, h = OS.h, A = OS.App, o = BW.defaults(), out = h('div', { class: 'note' });
    const sys = OS.ComboGen ? OS.ComboGen.systems.filter(s => s[3] === 'RC').map(s => s[0]) : ['RC-SMF'];
    const prev = () => { try { const r = BW.build(OS.clone(o)); out.textContent = r.report.slice(0, 3).join(' '); out.style.color = ''; } catch (e) { out.textContent = e.message; out.style.color = '#c92a2a'; } };
    const f = D.form(o, [['hdr', 'Geometry', 'hdr'], ['name', 'Model name', 'text'], ['xSpans', 'Bay widths in X (comma-separated)', 'text', 'm'], ['ySpans', 'Bay widths in Y', 'text', 'm'],
      ['ns', 'Number of stories', 'num'], ['h1', 'First story height', 'num', 'm'], ['h', 'Typical story height', 'num', 'm'], ['base', 'Base', 'select', ['Fixed', 'Pinned']],
      ['hdr', 'Materials and members', 'hdr'], ['fc', "Concrete f'c", 'num', 'MPa'], ['fy', 'Rebar fy', 'num', 'MPa'], ['colLow', 'Columns, lower stories (b x h)', 'text', 'mm'], ['nLow', 'Number of lower stories', 'num'],
      ['colUp', 'Columns, upper stories (b x h)', 'text', 'mm'], ['colBehavior', 'Column model', 'select', ['Fiber', 'Hinge', 'Elastic']], ['beam', 'Beams (b x h)', 'text', 'mm'], ['slabT', 'Slab thickness', 'num', 'mm'],
      ['walls', 'Shear walls', 'select', ['none', 'core', 'perimeter']], ['wallT', 'Wall thickness', 'num', 'mm', x => x.walls !== 'none'],
      ['hdr', 'Gravity loads (SNI 1727:2020)', 'hdr'], ['occ', 'Occupancy (live load)', 'select', BW.occupancy.map(x => x[0])], ['roof', 'Roof live load on the top floor', 'select', ['ya', 'tidak']],
      ['sidl', 'Super dead load (finishes, MEP)', 'num', 'kN/m²'], ['facade', 'Facade / wall line load on perimeter beams', 'num', 'kN/m'],
      ['hdr', 'Seismic (SNI 1726:2019)', 'hdr'], ['SS', 'SS (g)', 'num'], ['S1', 'S1 (g)', 'num'], ['cls', 'Site class', 'select', ['SA', 'SB', 'SC', 'SD', 'SE']], ['risk', 'Risk category', 'select', ['I', 'II', 'III', 'IV']],
      ['system', 'Structural system', 'select', sys], ['TL', 'TL', 'num', 's']], () => prev());
    D.open('New Building Wizard', h('div', {}, f, out), [h('button', { class: 'btn', onclick: () => D.close() }, 'Cancel'), h('button', { class: 'btn pri', onclick: () => {
      let r; try { r = BW.build(OS.clone(o)); } catch (e) { return OS.say(e.message); }
      D.close(); A.snapshot(); A.replaceModel(r.M); A.viewer.setView('3D'); OS.say(r.report.join('\n')); } }, 'Create Model')], '620px');
    prev();
  };
})(typeof window !== 'undefined' ? window : globalThis);
