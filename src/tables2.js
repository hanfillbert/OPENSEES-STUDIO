/* OpenSees Studio — more Show Tables (roadmap phase T): model definition by kind, connectivity, assignments, options,
   material lists, run messages, joint velocities / accelerations (time history), element forces by member type,
   modal participation factors and response-spectrum modal information.
   Units: kN, m, t, s; materials MPa; section dimensions mm. */
(function (G) {
  const OS = G.OS, T = OS.Tables;
  if (!T || !T.add) return;
  const M = () => OS.App.M, TOL = 1e-3;
  const num = v => typeof v === 'number' && isFinite(v) ? v : v ?? '';
  const r4 = v => (v == null || v === '' || !isFinite(v)) ? '' : +(+v).toPrecision(6);
  const yn = b => b ? 'yes' : 'no';
  const nodeMap = (m) => { const g = new Map(); m.nodes.forEach(n => g.set(n.id, n)); return g; };
  const storyOf = (m, z) => T.storyName(m, z);
  const len = (a, b) => Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
  const secOf = (m, n) => m.frameSections.find(s => s.name === n);
  const matOf = (m, n) => m.materials.find(x => x.name === n) || {};
  const barA = d => Math.PI * d * d / 4;
  const usedAs = (m, sec) => [...new Set(m.frames.filter(f => f.sec === sec).map(f => f.kind))].join(', ');
  const side = (o, s) => o ? (o[s] || o.max || o[Object.keys(o)[0]]) : null;

  // ======================= MODEL: SYSTEM DATA, OPTIONS =======================
  T.add('Model', 'System Data', 'Project information', ({ m }) => { const i = m.info || {};
    return { head: ['Item', 'Value'], rows: [['Model name', m.name || ''], ['Project', i.project || ''], ['Client', i.client || ''], ['Engineer', i.engineer || ''], ['Company', i.company || ''], ['Location', i.location || ''], ['Notes', i.notes || ''],
      ['Units', 'kN, m, t, s (materials MPa, section dimensions mm)'], ['Program', 'OpenSees Studio (analysis by OpenSees)'], ['Joints / frames / areas', `${m.nodes.length} / ${m.frames.length} / ${m.areas.length}`], ['Stories', m.stories.length - 1]], note: 'Edit with File › Project Information.' }; });

  T.add('Model', 'Options and Preferences Data', 'Analysis options', ({ m }) => { const s = m.settings || {};
    const rows = [['P-Delta on columns', yn(s.pdelta)], ['Gravity g (m/s²)', num(s.g)], ['Integration points per frame element', num(s.intPts)], ['Max shell mesh size (m)', num(s.meshSize)], ['Rigid-zone factor (rigid end offsets)', num(s.rigidZone ?? 0)],
      ['Stiffness of rigid links', num(s.rigidK)], ['Load segments for member loads', num(s.loadSeg)], ['Deformed-shape snapshots', num(s.snaps)],
      ['Allowable story drift Δa/hsx', num(s.driftLimit ?? 0.02)], ['Cd (drift)', num(s.driftCd ?? 1)], ['Ie (drift)', num(s.driftIe ?? 1)], ['ρ (drift limit Δa/ρ)', num(s.driftRho ?? 1)]];
    Object.entries(s.solver || {}).forEach(([k, v]) => rows.push(['Solver: ' + k, typeof v === 'object' ? JSON.stringify(v) : v]));
    return { head: ['Option', 'Value'], rows, note: 'Analyze › Analysis Options and Solver Settings.' }; });
  T.add('Model', 'Options and Preferences Data', 'Seismic design data (SNI 1726 / ASCE 7-16)', ({ m }) => { const s = (m.settings || {}).seismic; const sy = s && OS.ComboGen ? OS.ComboGen.system(s.system) : null;
    if (!s) return { head: [], rows: [], note: 'Not set: Define › Seismic Design Data & Load Combinations.' };
    return { head: ['Item', 'Value'], rows: [['Structural system', sy ? `${sy[1]} — ${sy[2]}` : s.system], ['R', s.R], ['Ω0', s.Omega0], ['Cd', s.Cd], ['Ie', s.Ie], ['ρ', s.rho], ['SDS (g)', s.SDS], ['SD1 (g)', s.SD1], ['Live-load factor in seismic combinations', s.fL]],
      note: 'R, Ω0, Cd: SNI 1726:2019 Table 12 (= ASCE 7-16 Table 12.2-1) for the chosen system, or entered.' }; });

  // ======================= MODEL: PROPERTY DEFINITIONS =======================
  const params = (x, skip) => Object.entries(x).filter(([k, v]) => !skip.includes(k) && (typeof v === 'number' || typeof v === 'string') && v !== '').map(([k, v]) => `${k}=${typeof v === 'number' ? +v.toPrecision(5) : v}`).join('  ');
  T.add('Model', 'Property Definitions', 'Material properties: concrete data', ({ m }) => ({ head: ['Material', 'OpenSees model', "f'c (MPa)", 'Ec (MPa)', 'ν', 'γ (kN/m³)', 'εc0', 'εcu', 'ft / f′c', 'Other arguments'],
    rows: m.materials.filter(x => x.type === 'Concrete').map(x => [x.name, x.model, num(x.fc), num(x.E), num(x.nu), num(x.gamma), num(x.ec0), num(x.ecu), num(x.ftRatio), params(x, ['name', 'type', 'model', 'fc', 'E', 'nu', 'gamma', 'ec0', 'ecu', 'ftRatio'])]) }));
  const steelRows = (m, ty) => m.materials.filter(x => x.type === ty).map(x => [x.name, x.model, num(x.fy), num(x.fu), num(x.E), num(x.nu), num(x.gamma), num(x.Ry), num(x.b), params(x, ['name', 'type', 'model', 'fy', 'fu', 'E', 'nu', 'gamma', 'Ry', 'b'])]);
  const steelHead = ['Material', 'OpenSees model', 'fy (MPa)', 'fu (MPa)', 'E (MPa)', 'ν', 'γ (kN/m³)', 'Ry', 'Hardening ratio b', 'Other arguments'];
  T.add('Model', 'Property Definitions', 'Material properties: structural steel data', ({ m }) => ({ head: steelHead, rows: steelRows(m, 'Steel'), note: 'Ry empty: the design uses 1.5 (fy ≤ 250 MPa) or 1.1 (AISC 341-16 Table A3.2, A36 / A992).' }));
  T.add('Model', 'Property Definitions', 'Material properties: rebar data', ({ m }) => ({ head: steelHead, rows: steelRows(m, 'Rebar') }));
  T.add('Model', 'Property Definitions', 'Material properties: stress–strain curves', ({ m }) => {
    const rows = []; m.materials.forEach(x => { let c = null; try { c = OS.Mat && OS.Mat.backbone ? OS.Mat.backbone(x) : null; } catch (e) { c = null; } if (!c || !c.x || !c.x.length) return;
      const n = c.x.length, step = Math.max(1, Math.floor(n / 24)); for (let i = 0; i < n; i += step) rows.push([x.name, x.model, r4(c.x[i]), r4(c.y[i])]); if ((n - 1) % step) rows.push([x.name, x.model, r4(c.x[n - 1]), r4(c.y[n - 1])]); });
    return { head: ['Material', 'Model', 'Strain / deformation', 'Stress (MPa) / force'], rows, note: 'Monotonic backbone (envelope) of the models with a closed form (concrete compression envelopes, IMK, Pinching4, MultiLinear); compression negative. Other models: see the material test in the material window.' }; });

  const secRows = (m, shapes, f) => m.frameSections.filter(s => shapes.includes(s.shape)).map(s => f(s, OS.secProps(s)));
  T.add('Model', 'Property Definitions', 'Frame sections: steel I / wide flange', ({ m }) => ({ head: ['Section', 'Material', 'Used as', 'd (mm)', 'bf (mm)', 'tf (mm)', 'tw (mm)', 'A (m²)', 'I33 (m⁴)', 'I22 (m⁴)', 'J (m⁴)', 'Zx (mm³)', 'Behavior', 'Connection', 'Panel zone'],
    rows: secRows(m, ['ISteel'], (s, p) => { const Zx = s.bf * s.tf * (s.d - s.tf) + s.tw * (s.d - 2 * s.tf) ** 2 / 4; return [s.name, s.mat || '', usedAs(m, s.name), s.d, s.bf, s.tf, s.tw, r4(p.A), r4(p.I3), r4(p.I2), r4(p.J), Math.round(Zx), s.behavior || 'Elastic', s.conn || 'none', s.pz === 'ya' ? 'yes' + (s.tdp ? ` (doubler ${s.tdp} mm)` : '') : 'no']; }) }));
  T.add('Model', 'Property Definitions', 'Frame sections: steel box & pipe', ({ m }) => ({ head: ['Section', 'Shape', 'Material', 'Used as', 'd / D (mm)', 'b (mm)', 't (mm)', 'A (m²)', 'I33 (m⁴)', 'I22 (m⁴)', 'J (m⁴)', 'Behavior'],
    rows: secRows(m, ['Box', 'Pipe'], (s, p) => [s.name, s.shape, s.mat || '', usedAs(m, s.name), s.shape === 'Box' ? s.d : s.D, s.shape === 'Box' ? s.b : '', s.t, r4(p.A), r4(p.I3), r4(p.I2), r4(p.J), s.behavior || 'Elastic']) }));
  T.add('Model', 'Property Definitions', 'Frame sections: concrete', ({ m }) => ({ head: ['Section', 'Shape', 'Concrete', 'Rebar', 'Used as', 'b (mm)', 'h (mm)', 'D (mm)', 'Cover (mm)', 'A (m²)', 'I33 (m⁴)', 'I22 (m⁴)', 'Modifiers A / I2 / I3 / J', 'Behavior', 'Confinement'],
    rows: secRows(m, ['RectRC', 'CircRC', 'PolyRC'], (s, p) => { const md = s.mod || {}; return [s.name, s.shape, s.mat || '', s.rebarMat || '', usedAs(m, s.name), num(s.b), num(s.h), num(s.D), num(s.cover), r4(p.A), r4(p.I3), r4(p.I2), [md.A ?? 1, md.I2 ?? 1, md.I3 ?? 1, md.J ?? 1].join(' / '), s.behavior || 'Elastic', s.confModel || (s.confK ? 'Factor K = ' + s.confK : '')]; }) }));
  const isBeamSec = (m, s) => m.frames.some(f => f.sec === s.name && f.kind === 'Beam');
  T.add('Model', 'Property Definitions', 'Frame sections: concrete beam reinforcing', ({ m }) => ({ head: ['Section', 'Top bars (outer layer)', 'Top 2nd layer', 'Bottom bars (outer layer)', 'Bottom 2nd layer', 'Bar Ø (mm)', 'As top (mm²)', 'As bottom (mm²)', 'Side bars per face', 'Stirrup Ø (mm)', 'Legs', 'Spacing (mm)', 'Cover (mm)'],
    rows: m.frameSections.filter(s => s.shape === 'RectRC' && isBeamSec(m, s)).map(s => { const nB = Math.max(2, s.nbB | 0), nT = +s.nbTop > 0 ? s.nbTop : nB, nb = +s.nbBot > 0 ? s.nbBot : nB, A1 = barA(s.dia);
      return [s.name, nT, s.nbTop2 | 0, nb, s.nbBot2 | 0, s.dia, Math.round((nT + (s.nbTop2 | 0)) * A1), Math.round((nb + (s.nbBot2 | 0)) * A1), Math.max(0, (s.nbH | 0) - 2), s.tie, s.legsY || s.legsX || 2, num(s.sTie), s.cover]; }),
    note: 'Sections used by beam objects. Bars from the section definition (the auto-design writes them there).' }));
  T.add('Model', 'Property Definitions', 'Frame sections: concrete column reinforcing', ({ m }) => ({ head: ['Section', 'Shape', 'Bars along b', 'Bars along h', 'Total bars', 'Bar Ø (mm)', 'Ast (mm²)', 'ρg', 'Tie Ø (mm)', 'Legs X', 'Legs Y', 'Spacing (mm)', 'Cover (mm)'],
    rows: m.frameSections.filter(s => (s.shape === 'RectRC' || s.shape === 'CircRC') && m.frames.some(f => f.sec === s.name && f.kind !== 'Beam')).map(s => { const nb = OS.rebarLayout(s).length, Ast = nb * barA(s.dia), Ag = s.shape === 'CircRC' ? barA(s.D) : s.b * s.h;
      return [s.name, s.shape, s.shape === 'RectRC' ? s.nbB : '', s.shape === 'RectRC' ? s.nbH : '', nb, s.dia, Math.round(Ast), +(Ast / Ag).toFixed(4), s.tie, num(s.legsX), num(s.legsY), num(s.sTie), s.cover]; }) }));
  T.add('Model', 'Property Definitions', 'Reinforcing bar sizes', () => ({ head: ['Bar', 'Diameter (mm)', 'Area (mm²)', 'Mass (kg/m)'],
    rows: [6, 8, 10, 13, 16, 19, 22, 25, 29, 32, 36, 40, 50].map(d => ['D' + d, d, +barA(d).toFixed(1), +(barA(d) * 1e-6 * 7850).toFixed(3)]), note: 'Nominal bar diameters; area πd²/4, mass with 7850 kg/m³.' }));
  T.add('Model', 'Load Definitions', 'Auto seismic loads (SNI 1726 §7.8)', () => { const a = T.ana(), rows = [];
    (a.autoSeismic || []).forEach(o => o.rows.slice().reverse().forEach(r => rows.push([o.pat, o.dir, r.story, r.h, r.w, +o.T.toFixed(4), +o.Cs.toFixed(5), +o.V.toFixed(2), +o.k.toFixed(3), r.Cvx, r.Fx, r.e, r.Mz])));
    return { head: ['Pattern', 'Direction', 'Story', 'h (m)', 'wx (kN)', 'T used (s)', 'Cs', 'V (kN)', 'k', 'Cvx', 'Fx (kN)', 'e (m)', 'Mz (kNm)'], rows,
      note: 'Equivalent lateral force of SNI 1726:2019 §7.8 (= ASCE 7-16 §12.8) on the Quake patterns marked Auto (Define › Auto Seismic Loads). wx from the Mass Source; Fx at the diaphragm centre of mass with Mz = Fx·e. ' + (rows.length ? '' : 'No automatic seismic pattern in this model.') }; });
  T.add('Model', 'Property Definitions', 'Infill equivalent struts (ASCE 41-17)', ({ m }) => { const a = T.ana(), seen = new Set();
    const rows = (a.infills || []).filter(s => !seen.has(s.aid) && seen.add(s.aid)).map(s => { const ar = m.areas.find(x => x.id === s.aid) || {}, z = (a.nodes.find(q => q[0] === s.i) || [])[3];
      return [s.aid, ar.sec || '', storyOf(m, z ?? 0), +(s.t * 1000).toFixed(0), s.Linf, s.hinf, s.hcol, s.th, s.lam, s.a0, s.aw, s.rf, s.w, s.Fc, s.Fs ?? '-', s.F, s.F < s.Fc ? 'bed-joint sliding' : 'crushing', s.hp < 1 ? `partial ${Math.round(s.hp * 100)} %: short column, free ${(s.hcol * (1 - s.hp)).toFixed(2)} m` : 'full height']; });
    return { head: ['Panel', 'Section', 'Story', 't (mm)', 'Linf (m)', 'hinf (m)', 'hcol (m)', 'θ (°)', 'λ1 (1/m)', 'a no opening (m)', 'opening ratio', 'reduction', 'a used (m)', 'F crushing (kN)', 'F sliding (kN)', 'strut strength (kN)', 'governs', 'height'], rows,
      note: 'ASCE 41-17 Chapter 11 equivalent compression strut (after Mainstone 1971): λ1 = [Eme·tinf·sin2θ/(4·Efe·Icol·hinf)]^¼, a = 0.175(λ1·hcol)^−0.4·rinf, with the clear panel length / height (beam and column depths removed), θ = atan(hinf/Linf), Efe·Icol of the adjacent column (stiffness modifiers included). ' +
        'Openings: αw = opening area / panel area from the Opening areas drawn in the panel (or the section value), reduction λ = 1 − 2αw^0.54 + αw^1.14 (Asteris, Giannopoulos & Chrysostomou 2012). Strength: f′m·a·t (crushing), or vme·Linf·t/cosθ when the expected bed-joint shear strength vme is given (expected infill shear strength = net bed-joint area × vme, ASCE 41-17 Chapter 11) — the smaller one is the peak of the Concrete01 strut. ' +
        'Partial-height panels end on the columns at the given height ratio: the column part above is a short column. ' + (rows.length ? '' : 'No infill panels in this model.') }; });
  T.add('Model', 'Property Definitions', 'Panel zone definitions', ({ m }) => { const a = T.ana(), pz = a.panelZones || [];
    const rows = pz.map(p => { const n = a.nodes.find(q => q[0] === p.node) || []; return [p.node, n[1] ?? '', n[2] ?? '', n[3] ?? '', storyOf(m, n[3]), p.My, p.gy, p.Vp]; });
    return { head: ['Joint (analysis tag)', 'X (m)', 'Y (m)', 'Z (m)', 'Story', 'My (kNm)', 'γy (rad)', 'Vp (kN)'], rows,
      note: 'Steel panel zones (Krawinkler scissors model) at joints where a beam with *panel zone = yes* frames into an I column. ' + (rows.length ? '' : 'None in this model.') }; });

  T.add('Model', 'Property Definitions', 'Joint shear spring definitions (old RC joints)', ({ m }) => { const a = T.ana(), js = a.jointSprings || [];
    const rows = js.map(j => { const n = a.nodes.find(q => q[0] === j.node) || []; return [j.fid, j.col, storyOf(m, n[3] ?? 0), j.type, yn(j.withT), j.conf ? '≥ 0.003' : '< 0.003', j.gamma, j.Aj, j.fc, j.Vjn, j.Mj, j.g1, j.gFail, j.gRes]; });
    return { head: ['Beam', 'Column', 'Story', 'Joint type', 'Transverse beams', 'ρ″', 'γ (psi)', 'Aj (mm²)', 'f′c (MPa)', 'Vjn (kN)', 'Mj at beam end (kNm)', 'γ elastic (rad)', 'γ at strength loss (rad)', 'γ residual (rad)'], rows,
      note: 'ASCE 41-17 §10.4.2.3: Vjn = λγ√f′c·Aj (psi; ×0.083 in MPa), γ from Table 10-12, Aj = hc × min(bc, bb + hc). Beam moment at joint failure ΣMb = Vjn/(1/jd − 1/Hc), jd = 0.875d, shared by the two beams of an interior joint. ' +
        'The transverse-beam condition is simplified (two transverse beams for an interior joint, one for an exterior joint). ' + (rows.length ? '' : 'No joint shear springs (Section › Old RC joint › joint shear spring = yes).') }; });
  T.add('Model', 'Property Definitions', 'Shear-critical columns: shear and axial failure drifts', ({ m }) => { const a = T.ana(), ss = a.shearSprings || [];
    const rows = ss.map(s => { const n = a.nodes.find(q => q[0] === s.nj) || []; return [s.fid ?? '', s.sec, storyOf(m, n[3] ?? 0), s.L, s.P, s.Vn2, s.Vn3, s.drift2, s.drift3, s.adrift2, s.adrift3]; });
    return { head: ['Column', 'Section', 'Story', 'L (m)', 'P (kN)', 'Vn2 (kN)', 'Vn3 (kN)', 'Shear failure drift 2', 'Shear failure drift 3', 'Axial failure drift 2', 'Axial failure drift 3'], rows,
      note: 'Shear failure: Elwood & Moehle (2005) Δs/L = 3/100 + 4ρ″ − v/(40√f′c) − P/(40Ag f′c) ≥ 1/100. Axial failure (shear-friction model, Elwood & Moehle 2005): Δa/L = (4/100)(1 + tan²θ)/(tanθ + P·s/(Ast·fyt·dc·tanθ)), θ = 65°, P from the axial load ratio of the section. ' +
        'Axial failure is a check after the run (collapse flag); the column is not removed from the model. ' + (rows.length ? '' : 'No shear springs (Section › shear spring at the column top = yes).') }; });

  T.add('Model', 'Property Definitions', 'Lap splices and bar development (old buildings)', ({ m }) => {
    const rows = m.frameSections.filter(s => ['RectRC', 'CircRC'].includes(s.shape) && (+s.lapLen > 0 || s.barType === 'plain')).map(s => {
      const sp = OS.OldRC.splice(m, s), d = sp || OS.OldRC.ld(m, s), eff = !sp ? 'no splice given' : sp.factor >= 0.999 ? 'none (fs ≥ fy)' :
        s.behavior === 'Fiber' ? 'rebar fy → fs in the fiber section' : s.behavior === 'Hinge' && (s.hingeSrc || 'Automatic IMK from this section') === 'Automatic IMK from this section' ? 'automatic hinge from fs' : 'not applied (elastic or user hinge) — reduce the strength by hand';
      return [s.name, s.barType === 'plain' ? 'plain' : 'deformed', s.dia, d.fy, d.fc, r4(d.cb), r4(d.Ktr), r4(d.conf), Math.round(d.ld), sp ? sp.lb : '', sp ? r4(sp.ratio) : '', sp ? Math.round(sp.fs) : '', sp ? r4(sp.factor) : '', eff]; });
    return { head: ['Section', 'Bars', 'db (mm)', 'fy (MPa)', 'f′c (MPa)', 'cb (mm)', 'Ktr (mm)', '(cb+Ktr)/db', 'ld (mm)', 'lb (mm)', 'lb/ld', 'fs (MPa)', 'fs/fy used', 'Effect in the model'], rows,
      note: 'ld from ACI 318-19 Eq. 25.4.2.4a (SI, ψt = ψe = 1, ψs = 0.8 for db ≤ 19 mm, ψg by grade, √f′c ≤ 8.3 MPa, (cb+Ktr)/db ≤ 2.5, Ktr = 40Atr/(s·n)); plain bars: 2 × ld (ASCE 41-17). ' +
        'Splice stress ASCE 41-17 §10.3.5: fs = 1.25fy(lb/ld)^(2/3) ≤ 1.25fy; when fs < fy the section strength is computed with fs (over the whole member). The strength drop after splice slip and bond-slip rotation are not modelled here. ' +
        'Plain bars also lower the effective stiffness (low bond): consider smaller stiffness modifiers. ' + (rows.length ? '' : 'No section with a lap splice length or plain bars.') }; });

  T.add('Model', 'Property Definitions', 'Bond-slip springs at column bases', ({ m }) => { const a = T.ana(), bs = a.bondSlip || [];
    const rows = bs.map(b => [b.fid, b.sec, b.node, b.Sy, b.Su, b.Le]);
    return { head: ['Column', 'Section', 'Support joint (analysis tag)', 'Sy (mm)', 'Su (mm)', 'Equivalent length Le = Sy/εy (m)'], rows,
      note: 'Bond_SP01 (Zhao & Sritharan 2007) in a zeroLengthSection at supported column ends: Sy = 2.54[db/8437 · fy/√f′c · (2α+1)]^(1/α) + 0.34 mm, α = 0.4; Su = 35Sy; b and R from the section. Concrete fibers: Concrete01 at f′c (core × confK), perfectly plastic at 0.8f′c, strains × Le (program assumption). ' + (rows.length ? '' : 'None (Section › bond-slip spring = yes, Fiber columns on supports).') }; });

  T.add('Model', 'Property Definitions', 'Semi-rigid steel connections (M–θ springs)', ({ m }) => { const a = T.ana(), sr = a.semiRigid || [];
    const rows = sr.map(q => [q.fid, q.sec, q.model, q.node, ...q.pts.flat()]);
    return { head: ['Beam', 'Section', 'Model', 'Joint (analysis tag)', 'θ1 (rad)', 'M1 (kNm)', 'θ2 (rad)', 'M2 (kNm)', 'θ3 (rad)', 'M3 (kNm)'], rows,
      note: 'Rotational spring about the beam major axis at each end: power model M = Rki·θ/(1 + (θ/θ0)^n)^(1/n), θ0 = Mu/Rki (Kishi & Chen 1990), or Richard–Abbott M = (Rki − Rkp)θ/(1 + |(Rki − Rkp)θ/M0|^n)^(1/n) + Rkp·θ, or user points; ' +
        'sampled at 0.5θ0, 2θ0 and 6θ0 into a Hysteretic material (no pinching). Rki, Mu and n come from tests or connection databases. ' + (rows.length ? '' : 'None (steel section › semi-rigid connection = yes).') }; });

  T.add('Model', 'Property Definitions', 'Composite sections (CFT / SRC)', ({ m }) => { const a = T.ana(), cs = a.composite || [];
    const rows = cs.map(c => [c.sec, c.kind, c.As, c.Asr, c.Ac, c.C, c.EA, c.EI3, c.EI2]);
    return { head: ['Section', 'Type', 'As steel (mm²)', 'Asr rebar (mm²)', 'Ac concrete (mm²)', 'C3 / C1', 'EA (kN)', 'EIeff major (kNm²)', 'EIeff minor (kNm²)'], rows,
      note: 'AISC 360-16 §I2: filled (CFT) EIeff = EsIs + EsIsr + C3EcIc, C3 = 0.45 + 3(As+Asr)/Ag ≤ 0.9; encased (SRC) EIeff = EsIs + 0.5EsIsr + C1EcIc, C1 = 0.25 + 3(As+Asr)/Ag ≤ 0.7. Used for Elastic / Hinge behavior; Fiber sections use the steel and concrete fibers directly (fill / core concrete, the steel I without overlapping concrete). Self-weight includes steel and concrete. ' + (rows.length ? '' : 'None (Box / Pipe › concrete fill, or RectRC › encased steel profile).') }; });

  T.add('Model', 'Property Definitions', 'Composite beams (steel + slab)', ({ m }) => { const a = T.ana(), cs = a.compBeams || [];
    const rows = cs.map(c => [c.sec, c.beff, c.tc, c.hr, c.nS ? c.Qn : '', c.nS || 'full', c.eta, c.Mp, c.MnPos, c.MnNeg, c.Is, c.Itr, c.Ilb, c.fiber ? 'fiber (steel + slab)' : c.pick]);
    return { head: ['Section', 'beff (mm)', 'tc (mm)', 'hr (mm)', 'Qn per stud (kN)', 'Studs', 'Composite ratio', 'Mp steel (kNm)', 'Mn+ composite (kNm)', 'Mn− steel + rebar (kNm)', 'Is (10⁶ mm⁴)', 'Itr (10⁶ mm⁴)', 'Ilb (10⁶ mm⁴)', 'Stiffness used'], rows,
      note: 'AISC 360-16 §I3: beff each side ≤ span/8, ≤ half the beam spacing, ≤ edge distance; Qn = 0.5Asa√(f′cEc) ≤ RgRpAsaFu (§I8.2a); Mn+ plastic with C = min(AsFy, 0.85f′c·beff·tc, ΣQn) (§I3.2a); Mn− = steel + slab rebar (§I3.2b). ' +
        'Nominal values (no φ). Itr is the transformed section with the concrete below the neutral axis cracked; Ilb is the lower bound of the Commentary to §I3.2. Elastic / Hinge members use the chosen I along their whole length (in reality the cracked negative-moment ends are softer; program simplification). ' +
        'Fiber members get a slab patch on top of the steel I with full interaction (partial composite only reduces Mn+ in this table). Concrete in deck ribs is ignored. Do not also model the same slab as shells with bending stiffness, or it is counted twice. ' + (rows.length ? '' : 'None (ISteel › composite beam = yes).') }; });

  T.add('Model', 'Property Definitions', 'Local buckling of steel plates', ({ m }) => { const a = T.ana(), rows = [];
    (a.localBuckle || []).forEach(q => q.plates.forEach(p => rows.push([q.sec, p.part, p.slender, p.scr, p.peak, p.ey, p.elb, +(p.elb / p.ey).toFixed(2), p.res, p.eres])));
    return { head: ['Section', 'Plate', 'b/t', 'σcr elastic (MPa)', 'Peak compression (MPa)', 'εy', 'Onset strain εlb', 'εlb/εy', 'Residual / peak', 'Strain at residual'], rows,
      note: 'Fiber steel plates in compression: σcr = k·π²E/(12(1−ν²))(t/b)², k = 0.43 for I flanges (b = bf/2), 4.0 for webs and box walls (clear width). Program model: stress peaks at min(Fy, σcr), local buckling starts at εlb = max(εy, σcr/E), then the stress drops linearly to the residual. ' +
        'This is a simple strain-based model; calibrate the residual and drop against tests or ASCE 41 / AISC 341 limits for the slenderness used. Tension keeps the material hardening. ' + (rows.length ? '' : 'None (ISteel / Box fiber section › local buckling = yes).') }; });

  T.add('Model', 'Property Definitions', 'Brace gusset plates and fracture', ({ m }) => { const a = T.ana(), rows = [];
    (a.gussets || []).forEach(g => { const s = (m.frameSections || []).find(x => x.name === g.sec) || {}, fr = (a.frames || []).filter(q => q.fid === g.fid), L = fr.reduce((x, q) => x + q.L, 0);
      const r = (() => { const p = OS.secProps(s); return Math.sqrt(Math.min(p.I2, p.I3) / p.A); })(), w = s.shape === 'Box' ? (Math.max(+s.b, +s.d) - 3 * s.t) / s.t : s.shape === 'Pipe' ? s.D / s.t : '';
      rows.push([g.fid, g.end, g.sec, g.tp, g.Ww, g.La, g.K, g.Mp, +(L / r).toFixed(1), w === '' ? '' : +w.toFixed(1), s.fatigue === 'ya' ? (s.fatE0 ?? 0.191) + ' / ' + (s.fatM ?? -0.458) : 'no fracture model']); });
    return { head: ['Brace', 'End', 'Section', 'tp (mm)', 'Whitmore Ww (mm)', 'Lavg (mm)', 'Kθ (kNm/rad)', 'Mp (kNm)', 'KL/r', 'w/t', 'Fatigue ε0 / m'], rows,
      note: 'Gusset plate as an out-of-plane rotational spring at each brace end (Hsiao, Lehman & Roeder 2012): Ww = W + 2Lw·tan30°, Kθ = E(Ww·tp³/12)/Lavg, Mp = Ww·tp²·Fy/4, Steel01 with 1 % hardening (program default). ' +
        'The initial camber is then out of the frame plane. Fracture: the low-cycle fatigue wrapper (Uriz & Mahin) removes a fiber when its damage reaches 1; choose ε0 and m for the brace (KL/r and w/t are listed to look them up in published calibrations). ' + (rows.length ? '' : 'None (buckling brace › gusset plates = yes).') }; });

  // ACI 318-19 §18.8 joint shear of special moment frames (F8), per joint and horizontal direction. Vu = 1.25fy(As,top of one beam + As,bot of the
  // other) − Vcol (§18.8.2.1), Vcol = ΣMpr/Hc (Mpr with 1.25fy, Hc = mean height of the columns above / below); Aj = h·bj, bj = min(bc, bb + h) (§18.8.4.2,
  // eccentricity rule not applied); Vn = γ·λ√f′c·Aj, γ from Table 18.8.4.3 (SI): column continuous — beam continuous & confined 1.7, beam continuous or
  // confined 1.25, neither 1.0; other columns 1.25 / 1.0 / 0.7 (verify against the code text); φ = 0.85 (§21.2.4.4). Confined = transverse beams on both
  // faces each at least 3/4 of the column width (§15.2.8, length condition not checked); beam continuous = beams on both faces in the direction.
  OS.JointACI = (m) => {
    const nd = {}; (m.nodes || []).forEach(n => nd[n.id] = n); const P = (id) => nd[id], sec = (f) => (m.frameSections || []).find(x => x.name === f.sec);
    const fr = (m.frames || []).filter(f => nd[f.i] && nd[f.j]), cols = fr.filter(f => f.kind === 'Column'), beams = fr.filter(f => f.kind === 'Beam');
    const out = [], ends = (f) => [f.i, f.j];
    const jIds = new Set(); cols.forEach(c => ends(c).forEach(id => jIds.add(id)));
    jIds.forEach(id => {
      const p = P(id), cAt = cols.filter(c => ends(c).includes(id)), below = cAt.find(c => { const o = P(c.i === id ? c.j : c.i); return o.z < p.z; }), above = cAt.find(c => { const o = P(c.i === id ? c.j : c.i); return o.z > p.z; });
      const col = below || above, cs = col && sec(col); if (!cs || cs.shape !== 'RectRC') return;
      const bAt = beams.filter(b => ends(b).includes(id)).map(b => { const o = P(b.i === id ? b.j : b.i), dx = o.x - p.x, dy = o.y - p.y; return { b, s: sec(b), dir: Math.abs(dx) >= Math.abs(dy) ? 'X' : 'Y', side: Math.sign(Math.abs(dx) >= Math.abs(dy) ? dx : dy) }; })
        .filter(q => q.s && q.s.shape === 'RectRC');
      if (!bAt.length) return;
      const Lc = (c) => { if (!c) return 0; const a = P(c.i), b = P(c.j); return Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z); }, Hc = above && below ? (Lc(above) + Lc(below)) / 2 : Lc(col);
      const cm = OS.matByName(m, cs.mat) || { fc: 30 }, fc = +cm.fc || 30, lam = 1;   // normalweight concrete (the material "lambda" is the Concrete02 unloading ratio)
      const cax = OS.frameAxes([P(col.i).x, P(col.i).y, P(col.i).z], [P(col.j).x, P(col.j).y, P(col.j).z], 'Column', col.angle);
      ['X', 'Y'].forEach(dir => {
        const bd = bAt.filter(q => q.dir === dir); if (!bd.length) return;
        const tr = bAt.filter(q => q.dir !== dir), u = dir === 'X' ? [1, 0, 0] : [0, 1, 0], alongH = Math.abs(OS.V.dot(cax.y, u)) >= Math.abs(OS.V.dot(cax.z, u));
        const h = alongH ? +cs.h : +cs.b, bc = alongH ? +cs.b : +cs.h;
        const As = (s) => { const bars = OS.rebarBars(s), top = bars.filter(q => q[0] > 0).reduce((a, q) => a + q[2], 0), bot = bars.filter(q => q[0] < 0).reduce((a, q) => a + q[2], 0); return { top, bot }; };
        const T = (s, A) => { const rb = OS.matByName(m, s.rebarMat) || { fy: 420 }, fy = +rb.fy || 420, d = +s.h - (+s.cover || 40) - (+s.tie || 10) - (+s.dia || 19) / 2, Tn = 1.25 * fy * A, a = Tn / (0.85 * fc * +s.b); return { T: Tn / 1000, Mpr: Tn * (d - a / 2) * 1e-6, fy }; };
        // the worst sway direction: tension at the top of one beam and the bottom of the other
        const neg = bd.filter(q => q.side < 0), pos = bd.filter(q => q.side > 0), pair = (l, r) => {
          const tl = l ? T(l.s, As(l.s).top) : { T: 0, Mpr: 0 }, br = r ? T(r.s, As(r.s).bot) : { T: 0, Mpr: 0 };
          return { Tsum: tl.T + br.T, Vcol: Hc > 0 ? (tl.Mpr + br.Mpr) / Hc : 0 }; };
        const c1 = pair(neg[0], pos[0]), c2 = pair(pos[0], neg[0]), c = c1.Tsum - c1.Vcol >= c2.Tsum - c2.Vcol ? c1 : c2, Vu = Math.max(0, c.Tsum - c.Vcol);
        const bb = Math.max(...bd.map(q => +q.s.b)), bj = Math.min(bc, bb + h), Aj = h * bj;
        const contCol = !!(above && below), contBeam = neg.length > 0 && pos.length > 0, trN = tr.filter(q => q.side < 0), trP = tr.filter(q => q.side > 0);
        const conf = trN.some(q => +q.s.b >= 0.75 * bc) && trP.some(q => +q.s.b >= 0.75 * bc);
        const g = contCol ? (contBeam && conf ? 1.7 : (contBeam || conf) ? 1.25 : 1.0) : (contBeam && conf ? 1.25 : (contBeam || conf) ? 1.0 : 0.7);
        const Vn = g * lam * Math.sqrt(fc) * Aj / 1000, phiVn = 0.85 * Vn;
        out.push({ node: id, col: col.id, dir, contCol, contBeam, conf, gamma: g, h, bj, Aj, fc, Tsum: c.Tsum, Vcol: c.Vcol, Vu, Vn, phiVn, ratio: Vu / phiVn });
      });
    });
    return out;
  };
  T.add('Design', 'Concrete Frame Design', 'RC joint shear (ACI 318-19 §18.8)', ({ m }) => { const rows = OS.JointACI(m).map(j => [j.node, j.col, j.dir, j.contCol ? 'yes' : 'no', j.contBeam ? 'yes' : 'no', j.conf ? 'yes' : 'no', j.gamma, j.h, Math.round(j.bj), r4(j.Tsum), r4(j.Vcol), r4(j.Vu), r4(j.phiVn), r4(j.ratio), j.ratio <= 1 ? 'OK' : 'NG']);
    return { head: ['Joint', 'Column', 'Direction', 'Column continuous', 'Beams on both faces', 'Confined by transverse beams', 'γ (SI)', 'h (mm)', 'bj (mm)', 'ΣT = 1.25fy·As (kN)', 'Vcol (kN)', 'Vu (kN)', 'φVn (kN)', 'Vu / φVn', 'Check'], rows,
      note: 'ACI 318-19 §18.8 (SNI 2847:2019 identical): Vu = 1.25fy(As,top + As,bot) − Vcol with Vcol = ΣMpr/Hc (§18.8.2.1); Aj = h·bj, bj = min(bc, bb + h) (§18.8.4.2, eccentricity limit not applied); Vn = γλ√f′c·Aj, γ (Table 18.8.4.3, SI): continuous column 1.7 / 1.25 / 1.0, other 1.25 / 1.0 / 0.7 for beam-continuous-and-confined / one of them / neither (verify against the code text); φ = 0.85. ' +
        'Bars come from the section definitions (top = local +2 face); slab bars are not included. Applies to rectangular RC beams and columns. For the nonlinear joint model see "Joint shear spring definitions" (ASCE 41). ' + (rows.length ? '' : 'No RC beam-column joints.') }; });

  // ======================= MODEL: FUNCTIONS =======================
  T.add('Model', 'Functions', 'Functions: response spectrum', ({ m }) => { const rows = [];
    (m.functions || []).filter(f => f.type === 'RS').forEach(f => { const T0 = f.SDS ? 0.2 * f.SD1 / f.SDS : '', Ts = f.SDS ? f.SD1 / f.SDS : ''; rows.push([f.name, num(f.SDS), num(f.SD1), num(f.TL), r4(T0), r4(Ts), (f.T || []).length, (f.Sa || []).length ? r4(Math.max(...f.Sa)) : '']); });
    return { head: ['Function', 'SDS (g)', 'SD1 (g)', 'TL (s)', 'T0 = 0.2SD1/SDS (s)', 'Ts = SD1/SDS (s)', 'Points', 'Max Sa (g)'], rows, note: 'SNI 1726:2019 §6.4 design spectrum (5 % damping) in g; the response-spectrum case multiplies by g × scale.' }; });
  T.add('Model', 'Functions', 'Functions: response spectrum points', ({ m }) => { const rows = [];
    (m.functions || []).filter(f => f.type === 'RS').forEach(f => { const s = (f.T && f.T.length) ? f : (OS.sniSpectrum ? OS.sniSpectrum(f.SDS || 0.8, f.SD1 || 0.5, f.TL || 6) : { T: [], Sa: [] }); s.T.forEach((t, i) => rows.push([f.name, t, r4(s.Sa[i])])); });
    return { head: ['Function', 'Period T (s)', 'Sa (g)'], rows }; });
  T.add('Model', 'Functions', 'Functions: time history', ({ m }) => ({ head: ['Function', 'dt (s)', 'Points', 'Duration (s)', 'Units', 'Peak |value|', 'Time of peak (s)', 'Source'],
    rows: (m.functions || []).filter(f => f.type === 'TH').map(f => { const v = f.values || []; let pk = 0, ip = 0; v.forEach((x, i) => { if (Math.abs(x) > pk) { pk = Math.abs(x); ip = i; } });
      return [f.name, num(f.dt), v.length, r4(v.length * (+f.dt || 0)), f.units || '', r4(pk), r4(ip * (+f.dt || 0)), f.file || f.source || '']; }) }));

  // ======================= MODEL: OTHER DEFINITIONS =======================
  T.add('Model', 'Other Definitions', 'Mass summary by group', ({ m }) => { const a = T.ana(), nm = nodeMap(m), tagAt = {};
    a.nodes.forEach(n => { tagAt[n[1].toFixed(3) + ',' + n[2].toFixed(3) + ',' + n[3].toFixed(3)] = n[0]; });
    const rows = (m.groups || []).map(g => { const tags = new Set();
      m.nodes.filter(n => (n.groups || []).includes(g.name)).forEach(n => { const t = tagAt[n.x.toFixed(3) + ',' + n.y.toFixed(3) + ',' + n.z.toFixed(3)]; if (t != null) tags.add(t); });
      m.frames.filter(f => (f.groups || []).includes(g.name)).forEach(f => [f.i, f.j].forEach(id => { const n = nm.get(id); const t = n && tagAt[n.x.toFixed(3) + ',' + n.y.toFixed(3) + ',' + n.z.toFixed(3)]; if (t != null) tags.add(t); }));
      let ms = 0; tags.forEach(t => { ms += +a.masses[t] || 0; }); return [g.name, tags.size, +ms.toFixed(3), +(ms * 9.81).toFixed(2)]; });
    return { head: ['Group', 'Joints with mass', 'Mass (t)', 'Weight (kN)'], rows, note: 'Lumped joint masses (as used in the analysis) at the joints of the group and at the end joints of its frames; a joint shared by two groups counts in both.' }; });
  T.add('Model', 'Other Definitions', 'Diaphragm definitions', ({ m }) => { const a = T.ana();
    return { head: ['Story', 'Z (m)', 'Rigid diaphragm', 'Constrained joints', 'Master joint (analysis tag)'], rows: m.stories.slice(1).reverse().map(s => { const d = (a.diaphragms || []).find(x => Math.abs((x.z ?? NaN) - s.elev) < TOL || x.story === s.name);
      return [s.name, s.elev, m.diaphragms && m.diaphragms[s.name] === 'semi' ? 'semi-rigid' : yn(m.diaphragms && m.diaphragms[s.name]), d ? (d.slaves || d.nodes || []).length : '', d ? (d.master ?? '') : '']; }), note: 'rigidDiaphragm with the master at the centre of mass of the floor.' }; });

  // ======================= MODEL: LOAD CASE DEFINITIONS =======================
  const caseTab = (type, head, f, note) => ({ m }) => ({ head: ['Case'].concat(head), rows: m.cases.filter(c => type.includes(c.type)).map(c => [c.name].concat(f(c))), note });
  const loadsTxt = c => (c.loads || []).map(l => `${l.pat}×${l.sf}`).join(' + ');
  T.add('Model', 'Load Case Definitions', 'Load cases: linear static', caseTab(['LinearStatic'], ['Loads (pattern × factor)', 'Run'], c => [loadsTxt(c), c.run === false ? 'no' : 'yes']));
  T.add('Model', 'Load Case Definitions', 'Load cases: modal (eigen)', caseTab(['Modal'], ['Number of modes', 'Starts from', 'Run'], c => [num(c.nModes), c.prev || 'unstressed', c.run === false ? 'no' : 'yes']));
  T.add('Model', 'Load Case Definitions', 'Load cases: response spectrum', caseTab(['ResponseSpectrum'], ['Function', 'Direction', 'Scale', 'Modes', 'Modal combination', 'Damping', 'Ecc. (%)'], c => [c.func || '', c.dir || '', num(c.scale), num(c.nModes), c.method || 'CQC', num(c.damping), num(c.ecc)],
    'Scale multiplies the spectrum (in g) by g; Ie/R after Define › Seismic Design Data with *Set RS case scale*.'));
  T.add('Model', 'Load Case Definitions', 'Load cases: nonlinear static & pushover', caseTab(['NonlinearStatic', 'Pushover'], ['Type', 'Starts from', 'Loads / pattern', 'Direction', 'Target (m or drift)', 'Steps', 'Protocol'], c => [c.type, c.prev || 'unstressed', c.type === 'Pushover' ? (c.pattern || '') : loadsTxt(c), c.dir || '', num(c.target), num(c.steps), c.protocol || '']));
  T.add('Model', 'Load Case Definitions', 'Load cases: time history', caseTab(['TimeHistory'], ['Function', 'Direction', 'Scale', 'dt (s)', 'Steps', 'Damping', 'Starts from', 'Free vibration after (s)'], c => [c.func || '', c.dir || '', num(c.scale), num(c.dt), num(c.steps), num(c.damping), c.prev || 'unstressed', num(c.tail)]));

  // ======================= MODEL: CONNECTIVITY / ASSIGNMENTS =======================
  const conn = (kind) => ({ m }) => { const nm = nodeMap(m);
    return { head: ['Frame', 'Story', 'Joint I', 'Joint J', 'XI (m)', 'YI (m)', 'ZI (m)', 'XJ (m)', 'YJ (m)', 'ZJ (m)', 'Length (m)', 'Section'],
      rows: m.frames.filter(f => f.kind === kind).map(f => { const a = nm.get(f.i), b = nm.get(f.j); if (!a || !b) return null; return [f.id, storyOf(m, Math.max(a.z, b.z)), f.i, f.j, a.x, a.y, a.z, b.x, b.y, b.z, +len(a, b).toFixed(4), f.sec]; }).filter(Boolean) }; };
  T.add('Model', 'Connectivity Data', 'Beam object connectivity', conn('Beam'), { idCol: 0, story: (r, st) => r[1] === st });
  T.add('Model', 'Connectivity Data', 'Column object connectivity', conn('Column'), { idCol: 0, story: (r, st) => r[1] === st });
  T.add('Model', 'Connectivity Data', 'Brace object connectivity', conn('Brace'), { idCol: 0, story: (r, st) => r[1] === st });
  T.add('Model', 'Joint Assignments', 'Joint assignments: restraints', ({ m }) => ({ head: ['Joint', 'X (m)', 'Y (m)', 'Z (m)', 'Ux', 'Uy', 'Uz', 'Rx', 'Ry', 'Rz'],
    rows: m.nodes.filter(n => (n.restraint || []).some(Boolean)).map(n => [n.id, n.x, n.y, n.z, ...[0, 1, 2, 3, 4, 5].map(k => (n.restraint || [])[k] ? 'fixed' : '')]) }), { idCol: 0 });
  T.add('Model', 'Joint Assignments', 'Joint assignments: springs', ({ m }) => ({ head: ['Joint', 'X (m)', 'Y (m)', 'Z (m)', 'Spring / support property'], rows: m.nodes.filter(n => n.spring).map(n => [n.id, n.x, n.y, n.z, typeof n.spring === 'object' ? JSON.stringify(n.spring) : n.spring]) }), { idCol: 0 });
  T.add('Model', 'Frame Assignments', 'Frame assignments: releases', ({ m }) => { const R = ['P', 'V2', 'V3', 'T', 'M2', 'M3'], lab = (v) => (v || []).map((x, k) => x ? (v.length === 3 ? ['T', 'M2', 'M3'][k] : R[k]) : '').filter(Boolean).join(' ');
    return { head: ['Frame', 'Type', 'Section', 'Released at I', 'Released at J'], rows: m.frames.filter(f => f.rel && ((f.rel.i || []).some(Boolean) || (f.rel.j || []).some(Boolean))).map(f => [f.id, f.kind, f.sec, lab(f.rel.i), lab(f.rel.j)]),
      note: 'Only frames with releases (moment releases at the ends: pinned connections).' }; }, { idCol: 0 });
  T.add('Model', 'Frame Assignments', 'Frame assignments: end length offsets', ({ m }) => { const a = T.ana();
    if (!+a.rigidZone) return { head: [], rows: [], note: 'Rigid end offsets are off (Analyze › Analysis Options › Rigid-zone factor = 0).' };
    return { head: ['Frame', 'Type', 'Segment', 'Offset at I (m)', 'Offset at J (m)', 'Flexible length (m)', 'Rigid-zone factor'], rows: a.frames.filter(f => f.off && (f.off[0] || f.off[1])).map(f => [f.fid, f.kind, f.seg, f.off[0], f.off[1], r4(f.Lf), a.rigidZone]) }; });
  T.add('Model', 'Frame Assignments', 'Frame assignments: local axes', ({ m }) => { const nm = nodeMap(m), P = id => { const n = nm.get(id); return [n.x, n.y, n.z]; };
    return { head: ['Frame', 'Type', 'Angle (°)', 'Local 1 (x, y, z)', 'Local 2 (x, y, z)', 'Local 3 (x, y, z)'], rows: m.frames.map(f => { if (!nm.get(f.i) || !nm.get(f.j)) return null; const ax = OS.frameAxes(P(f.i), P(f.j), f.kind, f.angle), v = q => q.map(x => +x.toFixed(4)).join(', ');
      return [f.id, f.kind, f.angle || 0, v(ax.x), v(ax.y), v(ax.z)]; }).filter(Boolean), note: 'Local 1 along the member (I → J), 2 and 3 the section axes (M3 about 3, depth h along 2).' }; }, { idCol: 0 });
  T.add('Model', 'Frame Assignments', 'Frame assignments: property modifiers', ({ m }) => ({ head: ['Section', 'Used as', 'A', 'I2 (minor)', 'I3 (major)', 'J', 'Members'],
    rows: m.frameSections.map(s => { const md = s.mod || {}, n = m.frames.filter(f => f.sec === s.name).length; return n ? [s.name, usedAs(m, s.name), md.A ?? 1, md.I2 ?? 1, md.I3 ?? 1, md.J ?? 1, n] : null; }).filter(Boolean),
    note: 'Stiffness modifiers of the elastic part (e.g. cracked sections ACI 318-19 Table 6.6.3.1.1: 0.35Ig beams, 0.70Ig columns).' }));
  T.add('Model', 'Frame Assignments', 'Frame assignments: groups', ({ m }) => ({ head: ['Frame', 'Type', 'Groups', 'Pier', 'Spandrel'], rows: m.frames.filter(f => (f.groups || []).length || f.pier || f.spandrel).map(f => [f.id, f.kind, (f.groups || []).join(', '), f.pier || '', f.spandrel || '']) }), { idCol: 0 });
  T.add('Model', 'Area Assignments', 'Area assignments: groups & labels', ({ m }) => ({ head: ['Area', 'Type', 'Section', 'Groups', 'Pier', 'Spandrel'], rows: m.areas.filter(a => (a.groups || []).length || a.pier || a.spandrel).map(a => [a.id, a.kind, a.sec, (a.groups || []).join(', '), a.pier || '', a.spandrel || '']) }), { idCol: 0 });

  // ======================= MODEL: MATERIAL LISTS =======================
  const quantities = (m) => { const nm = nodeMap(m), out = [];
    m.frames.forEach(f => { const s = secOf(m, f.sec), a = nm.get(f.i), b = nm.get(f.j); if (!s || !a || !b) return; const L = len(a, b), A = OS.secProps(s).A || 0;
      const mt = matOf(m, s.mat), rb = (s.shape === 'RectRC' || s.shape === 'CircRC') ? OS.rebarLayout(s).length * barA(s.dia) * 1e-6 : 0;
      out.push({ kind: f.kind, sec: s.name, story: storyOf(m, Math.max(a.z, b.z)), mat: s.mat, type: mt.type, L, V: A * L, W: A * L * (+mt.gamma || (mt.type === 'Concrete' ? 24 : 78.5)), rebar: rb * L * 7850 / 1000 }); });
    m.areas.forEach(ar => { const s = m.shellSections.find(x => x.name === ar.sec); if (!s) return; const P = ar.nodes.map(id => nm.get(id)).filter(Boolean); if (P.length < 3) return;
      let cx = 0, cy = 0, cz = 0; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; cx += p.y * q.z - p.z * q.y; cy += p.z * q.x - p.x * q.z; cz += p.x * q.y - p.y * q.x; }
      const Ar = Math.hypot(cx, cy, cz) / 2, mt = matOf(m, s.mat), V = Ar * (+s.t || 0) / 1000;
      out.push({ kind: ar.kind || 'Shell', sec: s.name, story: storyOf(m, Math.max(...P.map(p => p.z))), mat: s.mat, type: mt.type, L: Ar, V, W: V * (+mt.gamma || 24), rebar: ((+s.rhoV || 0) + (+s.rhoH || 0)) * V * 7850 / 1000 }); });
    return out; };
  const sumBy = (list, key) => { const g = new Map(); list.forEach(q => { const k = key(q); const e = g.get(k) || { n: 0, L: 0, V: 0, W: 0, rebar: 0, q }; e.n++; e.L += q.L; e.V += q.V; e.W += q.W; e.rebar += q.rebar; g.set(k, e); }); return g; };
  const QN = 'Gross volumes (overlaps at joints not deducted). Reinforcement: longitudinal bars of RC frame sections and ρ of shell sections (ties / hoops not included); steel mass 7850 kg/m³.';
  T.add('Model', 'Miscellaneous Data', 'Material list by object type', ({ m }) => ({ head: ['Object type', 'Material', 'Count', 'Length (m) / area (m²)', 'Volume (m³)', 'Weight (kN)', 'Reinforcement (t)'],
    rows: [...sumBy(quantities(m), q => q.kind + '|' + q.mat).values()].map(e => [e.q.kind, e.q.mat || '', e.n, +e.L.toFixed(3), +e.V.toFixed(3), +e.W.toFixed(1), +e.rebar.toFixed(3)]), note: QN }));
  T.add('Model', 'Miscellaneous Data', 'Material list by story', ({ m }) => { const g = sumBy(quantities(m), q => q.story + '|' + q.mat), order = m.stories.map(s => s.name).reverse();
    return { head: ['Story', 'Material', 'Material type', 'Volume (m³)', 'Weight (kN)', 'Reinforcement (t)', 'Steel weight (kN)'],
      rows: [...g.values()].sort((a, b) => order.indexOf(a.q.story) - order.indexOf(b.q.story)).map(e => [e.q.story, e.q.mat || '', e.q.type || '', +e.V.toFixed(3), +e.W.toFixed(1), +e.rebar.toFixed(3), e.q.type === 'Steel' ? +e.W.toFixed(1) : '']), note: QN }; }, { story: (r, st) => r[0] === st });

  // ======================= RESULTS: RUN INFORMATION =======================
  T.add('Results', 'Run Information', 'Analysis messages', ({ R }) => ({ head: ['Line', 'Message', 'Kind'], rows: (R.log || []).map((l, i) => [i + 1, String(l), /error|fail|not converge|no convergence/i.test(l) ? 'ERROR' : /warn|skipp|dropped|reduced|fallback/i.test(l) ? 'warning' : '']),
    note: 'Log of the OpenSees run (also in Analyze › Analysis Messages).' }), { needsR: true });

  // ======================= RESULTS: JOINT OUTPUT =======================
  const xyzOf = R => { const g = {}; R.model.nodes.forEach(n => { g[n[0]] = n; }); return g; };
  const stOf = (R, z) => { const s = (R.model.stories || []).find(s_ => Math.abs(s_.z - z) < TOL); return s ? s.name : ''; };
  T.add('Results', 'Joint Output', 'Joint drifts', ({ R, r, sd }) => { if (!r || !r.disp) return { head: [], rows: [] }; const d = side(r.disp, sd), st = (R.model.stories || []).slice().sort((a, b) => a.z - b.z), at = {};
    R.model.nodes.forEach(n => { if (+n[0] < 100000) (at[n[3].toFixed(3)] = at[n[3].toFixed(3)] || []).push(n); });
    const rows = []; for (let i = st.length - 1; i >= 1; i--) { const z = st[i].z, zb = st[i - 1].z, hh = z - zb, lo = {}; (at[zb.toFixed(3)] || []).forEach(n => { lo[n[1].toFixed(3) + ',' + n[2].toFixed(3)] = n[0]; });
      (at[z.toFixed(3)] || []).forEach(n => { const b = lo[n[1].toFixed(3) + ',' + n[2].toFixed(3)]; if (b == null || !d[n[0]] || !d[b]) return; const dx = d[n[0]][0] - d[b][0], dy = d[n[0]][1] - d[b][1];
        rows.push([st[i].name, n[0], n[1], n[2], n[3], r4(dx), r4(dy), r4(dx / hh), r4(dy / hh)]); }); }
    return { head: ['Story', 'Joint', 'X (m)', 'Y (m)', 'Z (m)', 'Δx (m)', 'Δy (m)', 'Drift X', 'Drift Y'], rows, note: 'Joints with a joint directly below on the next story level; drift = relative displacement / story height.' }; }, { needsR: true, needsCase: true, story: (r, st) => r[0] === st });
  T.add('Results', 'Joint Output', 'Story max / avg displacements', ({ R, r, sd }) => { if (!r || !r.disp) return { head: [], rows: [] }; const d = side(r.disp, sd), by = {};
    R.model.nodes.forEach(n => { if (+n[0] >= 100000 || !d[n[0]]) return; const s = stOf(R, n[3]); if (!s) return; (by[s] = by[s] || []).push(d[n[0]]); });
    const rows = (R.model.stories || []).slice().reverse().filter(s => by[s.name]).map(s => { const v = by[s.name], f = k => { const a = v.map(q => q[k]), mx = Math.max(...a.map(Math.abs)), mn = Math.min(...a.map(Math.abs)); return [mx, (mx + mn) / 2]; }, rt = (mx, av) => av > 1e-6 ? +(mx / av).toFixed(3) : '';
      const [mx, ax] = f(0), [my, ay] = f(1); return [s.name, s.z, r4(mx), r4(ax), rt(mx, ax), r4(my), r4(ay), rt(my, ay)]; });
    return { head: ['Story', 'Z (m)', 'Max |Ux| (m)', 'Avg Ux (m)', 'Ratio X', 'Max |Uy| (m)', 'Avg Uy (m)', 'Ratio Y'], rows, note: 'Average = (max + min)/2 of the story joints (the two extreme ends of the floor), as in SNI 1726 Table 13 1a/1b for displacements; for drifts see Torsional irregularity. Ratio left empty when the average is below 0.001 mm.' }; }, { needsR: true, needsCase: true, story: (r, st) => r[0] === st });
  const peakTab = (key, unit, note) => ({ R, r }) => { const jp = r && r.jointPeak && r.jointPeak[key]; if (!jp) return { head: [], rows: [], note: 'Time-history cases only (run with this version of the program).' }; const xyz = xyzOf(R);
    return { head: ['Joint', 'X (m)', 'Y (m)', 'Z (m)', 'Story', `|${unit[0]}X| peak (${unit[1]})`, `|${unit[0]}Y| peak (${unit[1]})`, `|${unit[0]}Z| peak (${unit[1]})`], rows: Object.entries(jp).filter(([t]) => +t < 100000 && xyz[t]).map(([t, v]) => { const p = xyz[t]; return [+t, p[1], p[2], p[3], stOf(R, p[3]), ...v]; }), note }; };
  T.add('Results', 'Time History Output', 'Joint velocities: relative', peakTab('vel', ['V', 'm/s'], 'Peak absolute values over the record, velocity relative to the ground.'), { needsR: true, needsCase: true, story: (r, st) => r[4] === st });
  T.add('Results', 'Time History Output', 'Joint velocities: absolute', peakTab('velAbs', ['V', 'm/s'], 'Relative velocity + ground velocity (trapezoidal integration of the ground acceleration) in the excitation direction.'), { needsR: true, needsCase: true, story: (r, st) => r[4] === st });
  T.add('Results', 'Time History Output', 'Joint accelerations: relative', peakTab('acc', ['A', 'm/s²'], 'Peak absolute values over the record, acceleration relative to the ground.'), { needsR: true, needsCase: true, story: (r, st) => r[4] === st });
  T.add('Results', 'Time History Output', 'Joint accelerations: absolute', peakTab('accAbs', ['A', 'm/s²'], 'Relative acceleration + ground acceleration in the excitation direction (total acceleration, for equipment and non-structural design).'), { needsR: true, needsCase: true, story: (r, st) => r[4] === st });
  T.add('Results', 'Time History Output', 'Story accelerations (peak floor acceleration)', ({ R, r }) => (r && r.pfa && typeof r.pfa === 'object' ? { head: ['Story', 'Z (m)', 'Peak absolute acceleration (g)', 'Peak absolute acceleration (m/s²)', 'PFA / PGA'],
    rows: (R.model.stories || []).slice().reverse().map(s => { const v = r.pfa[s.name]; if (v == null) return null; const pga = r.pfa[(R.model.stories[0] || {}).name] || 0; return [s.name, s.z, v, +(v * 9.81).toFixed(4), pga ? +(v / pga).toFixed(3) : '']; }).filter(Boolean),
    note: 'Absolute acceleration of the diaphragm master (or first joint) of each story in the excitation direction; the base row is the PGA.' } : { head: [], rows: [], note: 'Choose a time-history case.' }), { needsR: true, needsCase: true, story: (r, st) => r[0] === st });

  // ======================= RESULTS: ELEMENT OUTPUT =======================
  const COMP = ['P', 'V2', 'V3', 'T', 'M2', 'M3'];
  const elemForces = (kind) => ({ R, r, sd }) => { const f = r && (side(r.forces, sd) || r.forcesEnv); if (!f) return { head: [], rows: [] }; const n = R.nst || 3, rows = [], xyz = xyzOf(R);
    R.model.frames.filter(fr => fr.kind === kind).forEach(fr => { const F = f[fr.tag]; if (!F) return; const zi = (xyz[fr.i] || [])[3], zj = (xyz[fr.j] || [])[3], s = stOf(R, Math.max(zi, zj));
      for (let k = 0; k < n; k++) rows.push([s, fr.fid || '', fr.tag, fr.sec, +(fr.L * k / (n - 1)).toFixed(3), ...COMP.map((c, q) => F[q * n + k])]); });
    return { head: ['Story', 'Object', 'Element (tag)', 'Section', 'Station (m)', 'P (kN)', 'V2 (kN)', 'V3 (kN)', 'T (kNm)', 'M2 (kNm)', 'M3 (kNm)'], rows,
      note: 'Internal forces at the output stations of each analysis element (from end I), local axes; P + = tension. Time history / pushover: values at the end of the case, or the envelope of |value| when only the envelope is stored.' }; };
  T.add('Results', 'Element Output', 'Non-ductile failure check: column shear / axial, joint shear', ({ R, r }) => {
    const sp = r && r.springMax, md = (R && R.model) || {}, rows = [];
    if (!sp) return { head: [], rows: [], note: 'Only nonlinear cases with shear springs or joint shear springs record this check.' };
    const zOf = (tag) => ((md.nodes || []).find(q => q[0] === tag) || [])[3];
    (md.shearSprings || []).forEach((s, i) => { const v = sp.shear[i] || [0, 0, 0, 0], d = Math.max(v[0], v[1]), sh = v[2] > s.e2[0] || v[3] > s.e2[1] || v[0] > s.drift2 || v[1] > s.drift3, ax = sh && (v[0] > s.adrift2 || v[1] > s.adrift3);
      rows.push([s.fid ?? '', 'column', storyOf(M(), zOf(s.nj) ?? 0), r4(d), `${s.drift2} / ${s.drift3}`, `${s.adrift2} / ${s.adrift3}`, ax ? 'AXIAL FAILURE (collapse risk)' : sh ? 'shear failure' : 'OK']); });
    (md.jointSprings || []).forEach((j, i) => { const g = sp.joint[i] || 0;
      rows.push([j.fid, 'joint ' + j.type, storyOf(M(), zOf(j.node) ?? 0), r4(g), j.gFail, j.gRes, g > j.gRes ? 'JOINT AT RESIDUAL' : g > j.gFail ? 'joint shear failure' : 'OK']); });
    const fs = (r.mon && r.mon.springFirst) || {}, first = Object.keys(fs).map(k => `${k} at ${r.mon.xname || 'step'} = ${fs[k].x}`).join(', ');
    return { head: ['Object', 'Kind', 'Story', 'Max drift / joint shear angle', 'Shear failure drift 2 / 3 · joint γ loss', 'Axial failure drift 2 / 3 · joint γ residual', 'Status'], rows,
      note: 'Column drift = relative displacement of the column end joints / L per direction (max over the case). Shear failure when the column drift passes the shear-failure drift or the shear spring passes the end of its plateau; axial failure (Elwood & Moehle 2005) is checked only after shear failure. ' + (first ? 'First reached: ' + first + '.' : 'No failure reached in this case.') }; }, { needsR: true, needsCase: true });
  T.add('Results', 'Element Output', 'Buckling-restrained braces: core strain and adjusted strengths', ({ R, r }) => {
    const bb = (R && R.model && R.model.brbs) || [], dd = (r && r.brbDef) || [];
    const rows = bb.map((b, i) => { const d = dd[i] || [null, null], dby = b.fy * b.L / (b.KF * (b.Es || 200000)), Py = b.fy * b.Asc / 1000;
      return [b.fid, b.sec, b.Asc, b.L, b.Lc, b.KF, r4(Py), b.omega ? r4(b.omega * b.Ry * Py) : '', b.omega && b.beta ? r4(b.beta * b.omega * b.Ry * Py) : '',
        d[0] == null ? '' : r4(d[0] * 1000), d[1] == null ? '' : r4(d[1] * 1000), d[0] == null ? '' : r4(d[0] / b.Lc * 100), d[1] == null ? '' : r4(d[1] / b.Lc * 100), d[0] == null ? '' : r4(Math.max(d[0], -d[1]) / dby)]; });
    return { head: ['Brace', 'Section', 'Asc (mm²)', 'L (m)', 'Lysc (m)', 'KF', 'Pysc = Fy·Asc (kN)', 'Tmax = ωRyPysc (kN)', 'Cmax = βωRyPysc (kN)', 'Max elongation (mm)', 'Max shortening (mm)', 'Core strain tension (%)', 'Core strain compression (%)', 'Ductility Δ/Δby'], rows,
      note: 'Core strain ≈ brace deformation / yielding core length (elastic end segments neglected); Δby = Fy·L/(KF·Es). Adjusted brace strengths per AISC 341-16 §F4.2a with ω and β from qualification tests (not assumed by the program). ' +
        'Compare the strains / ductility with the qualified test values of the BRB product (AISC 341-16 Chapter K3). ' + (rows.length ? '' : 'No BRB in these results (Truss section › BRB = yes).') }; }, { needsR: true, needsCase: true });
  T.add('Results', 'Element Output', 'EBF shear links: link rotation', ({ R, r }) => {
    const ll = (R && R.model && R.model.ebfLinks) || [], g = (r && r.linkRot) || [];
    const rows = ll.map((l, i) => { if (l.kind === 'coupling') return null; const v = g[i]; return [l.fid, l.sec, l.e, l.Vp, l.Mp, l.rho, l.type, l.Ry, r4(l.Ry * l.Vp), v == null ? '' : r4(v), l.gCap, v == null ? '' : r4(v / l.gCap), v == null ? '' : v <= l.gCap ? 'OK' : 'NG']; }).filter(Boolean);
    return { head: ['Link', 'Section', 'e (m)', 'Vp = 0.6FyAlw (kN)', 'Mp = FyZ (kNm)', 'ρ = e·Vp/Mp', 'Type', 'Ry', 'Spring yield RyVp (kN)', 'Max link rotation γ (rad)', 'Limit (rad)', 'γ / limit', 'Check'], rows,
      note: 'AISC 341-16 §F3.5b Vp = 0.6FyAlw, Alw = (d − 2tf)tw (axial force in the link assumed ≤ 0.15Py); §F3.4a link rotation ≤ 0.08 rad for e ≤ 1.6Mp/Vp, ≤ 0.02 rad for e ≥ 2.6Mp/Vp, linear between. ' +
        'Model: shear spring (Steel01, Ks = G·Alw/e, yield RyVp, hardening ratio program default 0.03) in series with the link member, whose own section carries the flexure. γ = spring shear deformation / e (envelope over the case); the elastic flexural part is not included. ' + (rows.length ? '' : 'No EBF links in these results (ISteel beam section › EBF shear link = yes).') }; }, { needsR: true, needsCase: true });
  T.add('Model', 'Property Definitions', 'Coupling beams (diagonal reinforcement)', ({ m, R, r }) => {
    const a = R && R.model && R.model.ebfLinks ? R.model.ebfLinks : (T.ana().ebfLinks || []), g = (r && r.linkRot) || [];
    const rows = a.map((l, i) => l.kind === 'coupling' ? [l.fid, l.sec, l.e, l.ar, l.cls, l.alpha, l.Vd, l.Vmax, l.Vn, l.Vlim, r4(l.over * l.Vn), g[i] == null ? '' : r4(g[i])] : null).filter(Boolean);
    return { head: ['Beam', 'Section', 'ln (m)', 'ln/h', 'ACI 318-19 §18.10.7', 'α (°)', '2Avd·fy·sinα (kN)', '0.83√f′c·Acw (kN)', 'Vn (kN)', '0.33√f′c·Acw (kN)', 'Spring yield (kN)', 'Max shear rotation (rad, case)'], rows,
      note: 'ACI 318-19 §18.10.7.4 (SNI 2847:2019 identical): Vn = 2Avd·fy·sinα ≤ 0.83√f′c·Acw (SI), tan α = (h − 2yd)/ln. Classification: ln/h ≥ 4 design as a beam; ln/h < 2 and Vu > 0.33λ√f′c·Acw diagonal bars required; otherwise either. ' +
        'Model: shear spring in series at the i end (Steel01, Ks = (Ec/2.4)·Acw/ln, yield = factor·Vn, 1 % hardening — program defaults) with the beam carrying the flexure (set its stiffness modifier). The rotation column is the spring shear deformation / ln of the selected case; compare with ASCE 41-17 Table 10-19 for diagonally reinforced coupling beams. ' +
        (rows.length ? '' : 'None (RectRC beam section › coupling beam with diagonal bars = yes).') }; });
  // ACI 318-19 §18.10 special structural walls (F9), per pier and story from the pier forces at the story bottom (case values or envelope).
  OS.WallACI = (m, r) => {
    const nd = {}; (m.nodes || []).forEach(n => nd[n.id] = n); const cuts = r && r.cuts ? r.cuts : null, out = [];
    const val = (k) => { if (!cuts) return null; const a = (cuts.max || cuts)[k], b = cuts.min ? cuts.min[k] : null; if (!a) return null; return a.map((v, i) => b ? Math.max(Math.abs(v), Math.abs(b[i])) : Math.abs(v)); };
    (m.piers || []).forEach(pr => {
      const ar = (m.areas || []).filter(x => x.pier === pr.name && x.kind === 'Wall'); if (!ar.length) return;
      const ss = (m.shellSections || []).find(x => x.name === ar[0].sec) || {}, cm = OS.matByName(m, ss.mat) || { fc: 30 }, rb = OS.matByName(m, ss.rebarMat) || { fy: 420 };
      const pts = [...new Set(ar.flatMap(x => x.nodes))].map(id => nd[id]).filter(Boolean);
      const mx = pts.reduce((a, q) => a + q.x, 0) / pts.length, my = pts.reduce((a, q) => a + q.y, 0) / pts.length; let sxx = 0, syy = 0, sxy = 0;
      pts.forEach(q => { sxx += (q.x - mx) ** 2; syy += (q.y - my) ** 2; sxy += (q.x - mx) * (q.y - my); });
      const th = 0.5 * Math.atan2(2 * sxy, sxx - syy), ex = Math.cos(th), ey = Math.sin(th), pr2 = pts.map(q => q.x * ex + q.y * ey);
      const lw = (Math.max(...pr2) - Math.min(...pr2)) * 1000, tw = +ss.t || 200, hw = (Math.max(...pts.map(q => q.z)) - Math.min(...pts.map(q => q.z))) * 1000;
      const fc = +cm.fc || 30, fy = +rb.fy || 420, rt = +(ss.rhoH ?? 0), rl = +(ss.rhoV ?? 0), Acv = lw * tw, sq = Math.sqrt(fc), ratio = hw / lw;
      const ac = ratio <= 1.5 ? 0.25 : ratio >= 2 ? 0.17 : 0.25 - (ratio - 1.5) / 0.5 * 0.08;
      const Vn = Math.min((ac * sq + rt * fy) * Acv, 0.83 * sq * Acv) / 1000, phiVn = 0.75 * Vn, Ig = tw * lw ** 3 / 12;
      const stories = [...new Set((m.stories || []).map(x => x.name))], keys = cuts ? Object.keys(cuts.max || cuts).filter(k => k.startsWith(pr.name + '|') && k.endsWith('|Bottom')) : [];
      const list = keys.length ? keys : [null];
      list.forEach(k => {
        const v = k ? val(k) : null, story = k ? k.split('|')[1] : '', Pu = v ? v[0] : null, Vu = v ? v[1] : null, Mu = v ? v[5] : null;
        const sig = v ? Pu * 1e3 / Acv + Mu * 1e6 * (lw / 2) / Ig : null;
        out.push({ pier: pr.name, story, lw, tw, hw, ratio, fc, fy, rt, rl, ac, Acv, Vn, phiVn, Pu, Vu, Mu, sig,
          minOK: (rl >= 0.0025 && rt >= 0.0025) || (Vu != null && Vu * 1e3 <= 0.083 * sq * Acv), twoCurt: (Vu != null && Vu * 1e3 > 0.17 * sq * Acv) || ratio >= 2,
          sbe: sig == null ? null : sig > 0.2 * fc, ok: Vu == null ? null : Vu <= phiVn, order: stories.indexOf(story) });
      });
    });
    return out.sort((a, b) => a.pier < b.pier ? -1 : a.pier > b.pier ? 1 : b.order - a.order);
  };
  T.add('Design', 'Concrete Frame Design', 'RC walls (ACI 318-19 §18.10)', ({ m, r }) => {
    const rows = OS.WallACI(m, r).map(w => [w.pier, w.story, Math.round(w.lw), w.tw, +(w.ratio).toFixed(2), r4(w.ac), w.rl, w.rt, w.minOK ? 'OK' : 'NG (≥ 0.0025)', w.twoCurt ? 'yes' : 'no', r4(w.phiVn),
      w.Vu == null ? '' : r4(w.Vu), w.Vu == null ? '' : r4(w.Vu / w.phiVn), w.ok == null ? '' : w.ok ? 'OK' : 'NG', w.Pu == null ? '' : r4(w.Pu), w.Mu == null ? '' : r4(w.Mu), w.sig == null ? '' : r4(w.sig), w.sbe == null ? '' : w.sbe ? 'required' : 'not required']);
    return { head: ['Pier', 'Story', 'lw (mm)', 'tw (mm)', 'hw/lw', 'αc', 'ρl', 'ρt', 'Min. reinforcement', 'Two curtains', 'φVn (kN)', 'Vu (kN)', 'Vu / φVn', 'Shear', '|P| (kN)', '|M3| (kNm)', 'Edge stress (MPa)', 'Special boundary element'], rows,
      note: 'ACI 318-19 §18.10 (SNI 2847:2019 identical), using the pier forces at the bottom of each story for the selected case (largest magnitude of the envelope for nonlinear / combined cases; use a factored combination). ' +
        'Vn = (αc·λ√f′c + ρt·fy)·Acv ≤ 0.83√f′c·Acv (§18.10.4), αc = 0.25 for hw/lw ≤ 1.5, 0.17 for ≥ 2.0, linear between; φ = 0.75 (0.60 applies when the wall shear is not capacity-designed, §21.2.4.1). ' +
        'ρl, ρt ≥ 0.0025 unless Vu ≤ 0.083λ√f′c·Acv (§18.10.2.1); two curtains when Vu > 0.17λ√f′c·Acv or hw/lw ≥ 2 (§18.10.2.2). Special boundary elements by the stress method (§18.10.6.3): P/Ag + M·(lw/2)/Ig > 0.2f′c with gross section, compression taken with the absolute axial force (conservative). ' +
        'hw = height of the whole pier. λ = 1 (normalweight). ' + (rows.length ? '' : 'No wall piers (assign Pier labels to wall areas: Assign › Pier Label).') }; }, { needsCase: true });
  T.add('Results', 'Joint Output', 'Foundation soil pressure (Winkler springs)', ({ m, R, r }) => {
    const ww = (R && R.model && R.model.winkler) || [], d = r && r.disp ? (r.disp.min || r.disp) : null, dmx = r && r.disp && r.disp.max ? r.disp.max : null; if (!ww.length || !d) return { head: [], rows: [], note: 'No Winkler springs in these results (Shell slab section › ks > 0).' };
    const by = {}; ww.forEach(w => { const u = [d[w.node], dmx && dmx[w.node]].filter(Boolean).map(x => x[2]), uz = u.length ? Math.min(...u) : 0, q = w.ks * Math.max(0, -uz), qT = w.nt ? 0 : w.ks * Math.max(0, Math.max(...u, 0));
      const o = by[w.aid] || (by[w.aid] = { n: 0, qmax: 0, uzmin: 0, up: 0, tens: 0, A: 0, F: 0 }); o.n++; o.A += w.a; o.F += q * w.a; o.qmax = Math.max(o.qmax, q); o.uzmin = Math.min(o.uzmin, uz); if (u.some(x => x > 1e-9)) o.up++; o.tens = Math.max(o.tens, qT); });
    const rows = Object.entries(by).map(([aid, o]) => { const ar = (m.areas || []).find(a => a.id === aid) || {}, ss = (m.shellSections || []).find(x => x.name === ar.sec) || {}, qa = +ss.qa || 0;
      return [aid, ar.sec || '', ss.ks || '', o.n, +o.A.toFixed(3), +(o.uzmin * 1000).toFixed(3), +o.qmax.toFixed(2), +(o.F / Math.max(o.A, 1e-9)).toFixed(2), o.tens ? +o.tens.toFixed(2) : 0, o.up, qa || '', qa ? (o.qmax <= qa ? 'OK' : 'NG') : '']; });
    return { head: ['Area', 'Section', 'ks (kN/m³)', 'Spring joints', 'Area (m²)', 'Max settlement (mm)', 'q max (kPa)', 'q average (kPa)', 'Tension in springs (kPa)', 'Joints lifting off', 'qa (kPa)', 'Check'], rows,
      note: 'Winkler springs: k = ks·(tributary area) per mesh joint, q = ks·settlement (no-tension springs give q = 0 when the joint lifts). Use a service combination for the allowable soil pressure. Tension > 0 means the soil would need to pull the mat down: allow uplift (no-tension springs) or check the overturning.' }; }, { needsR: true, needsCase: true });
  T.add('Results', 'Structure Output', 'Staged construction: P-Δ of the partly built structure', ({ R }) => {
    const rows = []; let al = null; Object.entries((R && R.cases) || {}).forEach(([k, r]) => { const q = r.stagePD; if (!q) return; al = q.alpha;
      q.stages.forEach(sg => sg.stories.forEach(x => { const th = Math.max(x.thx, x.thy); rows.push([k, sg.stage, sg.z, x.name, x.h, x.P, x.V, +(x.dx * 1000).toFixed(4), x.thx, x.ampx ?? '∞', +(x.dy * 1000).toFixed(4), x.thy, x.ampy ?? '∞', th <= 0.1 ? 'OK (θ ≤ 0.10)' : th < 0.25 ? 'P-Δ significant' : 'UNSTABLE / brace']); })); });
    return { head: ['Case', 'Stage', 'Built up to z (m)', 'Story', 'h (m)', 'P above (kN)', 'Notional V (kN)', 'Δx (mm)', 'θx', '1/(1-θx)', 'Δy (mm)', 'θy', '1/(1-θy)', 'Check'], rows,
      note: rows.length ? `Each construction stage: only the stories built so far, gravity of each built level from the stage reactions, notional lateral loads Ni = ${al}·Yi (AISC 360-16 C2.2b, verify) one direction at a time. θ = P·Δ/(V·h) (form of SNI 1726 §7.8.7, identical to ASCE 7-16 §12.8.7, at service level: no Cd, Ie). θ > 0.10: include P-Δ / temporary bracing for that stage.` : 'Run a LinearStatic case with Staged construction = ya and P-Δ check = ya.' };
  }, { needsR: true });
  T.add('Results', 'Structure Output', 'Progressive collapse: column removal', ({ R }) => {
    const rows = []; Object.entries((R && R.cases) || {}).forEach(([k, r]) => { const q = r.removal; if (!q) return;
      const hm = r.hingeMax || [], hs = (R.model.hinges || []), lv = { CP: 0, E: 0 }; hm.forEach((v, i) => { const ac = (hs[i] || {}).ac; if (!ac) return; const tp = Math.abs(v); if (tp > (ac.CP || 1e9)) lv.CP++; if (tp > (ac.b || 1e9)) lv.E++; });
      const stable = r.ok !== false && Math.abs(q.vEnd) < 0.01 && lv.E === 0;
      rows.push([k, q.cols.join(', '), q.tr, r4(q.uzMax * 1000), r4(q.uzEnd * 1000), r4(q.vEnd * 1000), lv.CP, lv.E, r.ok === false ? 'analysis stopped: ' + (r.msg || '') : stable ? 'stable — alternate path found' : 'not stable / hinges beyond b — collapse likely']); });
    return { head: ['Case', 'Removed columns', 'tr (s)', 'Max vertical displacement (mm)', 'Final displacement (mm)', 'Final velocity (mm/s)', 'Hinges beyond CP', 'Hinges beyond b (strength loss)', 'Result'], rows,
      note: 'GSA 2016 / UFC 4-023-03 alternate path, nonlinear dynamic: gravity 1.2D + 0.5L on the intact structure, sudden removal (forces to zero in tr), free vibration. Stable = the analysis converged, the joint above the removed column has come to rest (|v| < 10 mm/s) and no hinge passed b. ' +
        'Check each hinge against the acceptance criteria of the code chosen (UFC 4-023-03 uses ASCE 41 modeling parameters and acceptance criteria) in the hinge tables of this case. ' + (rows.length ? '' : 'No ColumnRemoval case in these results (Define › Load Cases › Analysis type ColumnRemoval).') }; }, { needsR: true });
  T.add('Results', 'Element Output', 'Element forces: columns', elemForces('Column'), { needsR: true, needsCase: true, idCol: 1, story: (r, st) => r[0] === st });
  T.add('Results', 'Element Output', 'Element forces: beams', elemForces('Beam'), { needsR: true, needsCase: true, idCol: 1, story: (r, st) => r[0] === st });
  T.add('Results', 'Element Output', 'Element forces: braces', elemForces('Brace'), { needsR: true, needsCase: true, idCol: 1, story: (r, st) => r[0] === st });
  T.add('Results', 'Element Output', 'Objects and elements: frames', ({ R }) => ({ head: ['Object', 'Type', 'Section', 'Analysis element (tag)', 'Segment', 'Joint I (tag)', 'Joint J (tag)', 'Length (m)'], rows: R.model.frames.map(f => [f.fid || '', f.kind, f.sec, f.tag, f.seg ?? '', f.i, f.j, f.L]),
    note: 'A frame object is split into several analysis elements where other members or slab edges meet it.' }), { needsR: true, idCol: 0 });
  T.add('Results', 'Element Output', 'Objects and elements: joints', ({ R, m }) => { const at = {}; m.nodes.forEach(n => { at[n.x.toFixed(3) + ',' + n.y.toFixed(3) + ',' + n.z.toFixed(3)] = n.id; });
    return { head: ['Analysis joint (tag)', 'Joint object', 'X (m)', 'Y (m)', 'Z (m)', 'Story'], rows: R.model.nodes.map(n => [n[0], at[n[1].toFixed(3) + ',' + n[2].toFixed(3) + ',' + n[3].toFixed(3)] || (n[0] >= 100000 ? '(internal)' : '(mesh)'), n[1], n[2], n[3], stOf(R, n[3])]),
      note: 'Joints created by the mesh (shell meshing, member splits) have no joint object; tags ≥ 100000 are internal (diaphragm masters, hinge / panel-zone nodes).' }; }, { needsR: true });

  // ======================= RESULTS: MODAL INFORMATION =======================
  const modal = R => Object.entries(R.cases).find(([, c]) => c.modes);
  T.add('Results', 'Modal Information', 'Modal participation factors', ({ R }) => { const mc = modal(R); if (!mc) return { head: [], rows: [], note: 'No modal case in these results.' };
    return { head: ['Mode', 'Period (s)', 'Γx', 'Γy', 'Γz', 'Effective mass X (t)', 'Effective mass Y (t)', 'Effective mass Z (t)'], rows: mc[1].modes.map(x => [x.mode, x.T, x.Gx ?? '', x.Gy ?? '', x.Gz ?? '', x.Mx ?? '', x.My ?? '', x.Mz ?? '']),
      note: `Case ${mc[0]}. Γ = Lₙ/Mₙ with Lₙ = Σ m·φ (direction), Mₙ = Σ m·φ² — mode shapes as returned by OpenSees (not mass-normalised, so Γ depends on the scaling; the effective mass Lₙ²/Mₙ does not).` }; }, { needsR: true });
  T.add('Results', 'Modal Information', 'Modal load participation ratios', ({ R }) => { const mc = modal(R); if (!mc) return { head: [], rows: [], note: 'No modal case in these results.' }; const L = mc[1].modes[mc[1].modes.length - 1] || {};
    return { head: ['Case', 'Load', 'Dynamic participation (%)', 'Modes'], rows: [['UX', 'Acceleration X', +(100 * (L.SumUx || 0)).toFixed(2)], ['UY', 'Acceleration Y', +(100 * (L.SumUy || 0)).toFixed(2)], ['UZ', 'Acceleration Z', +(100 * (L.SumUz || 0)).toFixed(2)]].map(r => [mc[0], ...r.slice(1), mc[1].modes.length]),
      note: 'For ground-acceleration loads the dynamic load participation equals the cumulative effective-mass ratio. SNI 1726 §7.9.1.1 asks for at least 100 % (or 90 % with the rest checked as in the standard) of the mass in each direction. Static load participation (needs a static solution per load) is not computed.' }; }, { needsR: true });
  T.add('Results', 'Modal Information', 'Response spectrum modal information', ({ R, m }) => { const mc = modal(R); if (!mc) return { head: [], rows: [], note: 'No modal case in these results.' }; const rows = [];
    Object.entries(R.cases).filter(([, c]) => c.caseType === 'ResponseSpectrum').forEach(([k]) => { const def = m.cases.find(c => c.name === k) || {}, fn = (m.functions || []).find(f => f.name === def.func) || {};
      const sp = (fn.T && fn.T.length) ? fn : (OS.sniSpectrum ? OS.sniSpectrum(fn.SDS || 0.8, fn.SD1 || 0.5, fn.TL || 6) : null); if (!sp) return;
      const Sa = t => { const X = sp.T, Y = sp.Sa; if (t <= X[0]) return Y[0]; for (let i = 1; i < X.length; i++) if (t <= X[i]) return Y[i - 1] + (Y[i] - Y[i - 1]) * (t - X[i - 1]) / (X[i] - X[i - 1]); return Y[Y.length - 1]; };
      const di = def.dir === 'Y' ? 'y' : def.dir === 'Z' ? 'z' : 'x', g = (m.settings || {}).g || 9.81, sc = +def.scale || 1;
      mc[1].modes.forEach(x => { const sa = Sa(x.T), w = x.omega || (x.T ? 2 * Math.PI / x.T : 0), G_ = x['G' + di] || 0, A = sa * g * sc;
        rows.push([k, def.dir || '', x.mode, x.T, r4(sa), r4(A), r4(w ? G_ * A / (w * w) : 0), x['U' + di] ?? '']); }); });
    return { head: ['Case', 'Direction', 'Mode', 'Period (s)', 'Sa from function (g)', 'Design acceleration Sa·g·scale (m/s²)', 'Modal amplitude Γ·A/ω²', 'Mass ratio in direction'], rows,
      note: 'Spectral values interpolated from the function at each period (linear). The runner may use fewer modes than listed (as many as the case asks for and the model has).' }; }, { needsR: true });
})(typeof window !== 'undefined' ? window : globalThis);
