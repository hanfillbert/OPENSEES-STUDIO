/* OpenSees Studio — laboratory specimen 2D: free drawing editor (roadmap V3, "assemble the specimen yourself").
   The user draws the specimen: nodes, frame members (fiber RC or elastic sections), joint panels at a node
   (beamColumnJoint, Joint2D or rigid), walls (MVLEM / SFI_MVLEM), springs to the ground, member-end rotational springs,
   supports, constant loads, the actuator (control node and direction) and monitoring points. The app supplies the material,
   section and wall libraries and the automatic parameters (joint panel, BarSlip, MVLEM shear spring); every value can be
   overwritten. Units: N, mm, MPa (springs: N/mm or N·mm/rad); loads in kN. Coordinates x to the right, y up. */
(function (G) {
  const OS = G.OS, S = OS.Spec;
  const { conc02, concCM, st02, stMPF, rcSec, r6 } = S._h;
  const sq = Math.sqrt;

  // ---------- libraries ----------
  S.MATMODELS = ['Concrete02', 'ConcreteCM', 'Steel02', 'SteelMPF', 'Elastic', 'ElasticPP', 'Hysteretic'];
  S.matFields = (m) => ({ Concrete02: ['fc', 'K', 'ftR'], ConcreteCM: ['fc', 'K', 'ftR'], Steel02: ['fy', 'fu', 'Es', 'bh'], SteelMPF: ['fy', 'fu', 'Es', 'bh'], Elastic: ['E'], ElasticPP: ['E', 'fy'], Hysteretic: ['s1', 'e1', 's2', 'e2', 's3', 'e3', 'pinchX', 'pinchY'] })[m.model] || [];
  S.matArgs = (m) => {
    const o = { fc: +m.fc || 30, ftR: +(m.ftR ?? 0.1), fy: +m.fy || 420, fu: +m.fu || 600, Es: +m.Es || 200000, bh: +(m.bh ?? 0.01) }, K = +m.K || 1;
    switch (m.model) {
      case 'Concrete02': return conc02(o, K);
      case 'ConcreteCM': return concCM(o, K);
      case 'Steel02': return st02(o);
      case 'SteelMPF': return stMPF(o);
      case 'ElasticPP': return { type: 'ElasticPP', args: [+m.E, (+m.fy) / (+m.E)] };
      case 'Hysteretic': { const a = ['s1', 'e1', 's2', 'e2', 's3', 'e3'].map(k => +m[k] || 0); return { type: 'Hysteretic', args: [...a, ...a.map(v => -v), +(m.pinchX ?? 1), +(m.pinchY ?? 1), 0, 0, 0] }; }
      default: return { type: 'Elastic', args: [+m.E || 1] };
    }
  };
  S.libDefaults = () => ({
    mats: [{ name: 'Core concrete', model: 'Concrete02', fc: 30, K: 1.2, ftR: 0.1 }, { name: 'Cover concrete', model: 'Concrete02', fc: 30, K: 1, ftR: 0.1 }, { name: 'Rebar', model: 'Steel02', fy: 420, fu: 600, Es: 200000, bh: 0.01 },
      { name: 'Wall concrete (CM)', model: 'ConcreteCM', fc: 30, K: 1, ftR: 0.1 }, { name: 'Wall boundary (CM)', model: 'ConcreteCM', fc: 30, K: 1.2, ftR: 0.1 }, { name: 'Wall rebar (MPF)', model: 'SteelMPF', fy: 420, fu: 600, Es: 200000, bh: 0.01 },
      { name: 'Rotational spring', model: 'Hysteretic', s1: 1e8, e1: 0.002, s2: 2e8, e2: 0.02, s3: 1e8, e3: 0.06, pinchX: 0.8, pinchY: 0.2 }],
    secs: [{ name: 'Column 400x400', type: 'RC', b: 400, h: 400, cov: 50, nT: 4, nB: 4, nS: 0, db: 19, core: 'Core concrete', cover: 'Cover concrete', steel: 'Rebar' },
      { name: 'Beam 300x500', type: 'RC', b: 300, h: 500, cov: 50, nT: 4, nB: 3, nS: 0, db: 19, core: 'Core concrete', cover: 'Cover concrete', steel: 'Rebar' },
      { name: 'Rigid stub', type: 'Elastic', E: 2.5e5, A: 1e6, I: 1e11 }],
    wsecs: [{ name: 'Wall 1200x150', model: 'MVLEM', lw: 1200, tw: 150, lbe: 200, rhoB: 0.03, rhoW: 0.0035, rhoH: 0.0035, m: 8, cR: 0.4, concB: 'Core concrete', concW: 'Cover concrete', steel: 'Rebar', kH: null, nu: 0.1, alfadow: 0.01 }]
  });
  const d0 = S.defaults;
  S.defaults = (type) => {
    if (type !== 'custom') return d0(type);
    return Object.assign(d0('column'), { name: 'Specimen (drawn)', type: 'custom', P: 0, Hd: null, pdelta: true, grid: 50, lib: S.libDefaults(),
      g: { nodes: [], members: [], joints: [], walls: [], springs: [], supports: {}, loads: [], control: null, monitors: [] } });
  };

  // manual springs of a joint (empty = automatic). beamColumnJoint order: node 1 bottom (bar slip left / right, interface shear),
  // node 2 right (bottom bars / top bars / shear), node 3 top, node 4 left, then the shear panel (13 materials).
  S.BCJ_SLOTS = [['bottom_L', 'Bottom face — bar slip, left bars', 'node1BarSlipL'], ['bottom_R', 'Bottom face — bar slip, right bars', 'node1BarSlipR'], ['bottom_S', 'Bottom face — interface shear', 'node1InterfaceShear'],
    ['right_B', 'Right face — bar slip, bottom bars', 'node2BarSlipB'], ['right_T', 'Right face — bar slip, top bars', 'node2BarSlipT'], ['right_S', 'Right face — interface shear', 'node2InterfaceShear'],
    ['top_L', 'Top face — bar slip, left bars', 'node3BarSlipL'], ['top_R', 'Top face — bar slip, right bars', 'node3BarSlipR'], ['top_S', 'Top face — interface shear', 'node3InterfaceShear'],
    ['left_B', 'Left face — bar slip, bottom bars', 'node4BarSlipB'], ['left_T', 'Left face — bar slip, top bars', 'node4BarSlipT'], ['left_S', 'Left face — interface shear', 'node4InterfaceShear']];
  S.FACES = ['bottom', 'right', 'top', 'left'];
  // wall macro-fibers k1 … km (from the left edge): the user's table when "custom", otherwise boundary / web from lw, lbe, ρ
  S.wallFibers = (ws) => {
    if (ws.custom && Array.isArray(ws.fibers) && ws.fibers.length) return ws.fibers.map(f => ({ w: +f.w, t: +f.t || +ws.tw, rho: +f.rho, conc: f.conc || ws.concW, steel: f.steel || ws.steel }));
    const m = Math.max(4, +ws.m | 0), nb = Math.max(1, Math.round(m * ws.lbe / ws.lw)), nw = Math.max(1, m - 2 * nb), out = [];
    for (let k = 0; k < 2 * nb + nw; k++) { const isB = k < nb || k >= nb + nw; out.push({ w: +(isB ? ws.lbe / nb : (ws.lw - 2 * ws.lbe) / nw).toPrecision(12), t: +ws.tw, rho: isB ? +ws.rhoB : +ws.rhoW, conc: isB ? ws.concB : ws.concW, steel: ws.steel }); }
    return out;
  };

  // ---------- geometry helpers ----------
  const byId = (a, id) => a.find(x => x.id === id);
  const nextId = (a, p) => { let k = 1; while (a.some(x => x.id === p + k)) k++; return p + k; };
  const face = (dx, dy) => Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'top' : 'bottom');
  // joint dimensions: column depth hc (from a vertical member), beam depth hb (from a horizontal member), widths
  S.jointDims = (o, j) => {
    const g = o.g, n = byId(g.nodes, j.node), at = g.members.filter(m => m.i === j.node || m.j === j.node), out = { faces: {} };
    at.forEach(m => { const other = byId(g.nodes, m.i === j.node ? m.j : m.i); const f = face(other.x - n.x, other.y - n.y); out.faces[f] = m; });
    const sec = m => m && byId(o.lib.secs, m.sec), colS = sec(out.faces.top || out.faces.bottom), bmS = sec(out.faces.right || out.faces.left);
    out.colS = colS; out.bmS = bmS;
    out.hc = +j.hc || (colS && colS.type === 'RC' ? +colS.h : 400); out.hb = +j.hb || (bmS && bmS.type === 'RC' ? +bmS.h : 500);
    out.bc = colS && colS.type === 'RC' ? +colS.b : 400; out.bb = bmS && bmS.type === 'RC' ? +bmS.b : 300;
    out.interior = !!(out.faces.left && out.faces.right);
    return out;
  };
  S.jointPanel = (o, j) => { const d = S.jointDims(o, j), cm = d.colS && byId(o.lib.mats, d.colS.core) || d.bmS && byId(o.lib.mats, d.bmS.core) || { fc: 30 };
    return Object.assign(S.panel({ fc: +cm.fc || 30, bc: d.bc, bb: d.bb, hc: d.hc, hb: d.hb, bj: j.bj, jtype: d.interior ? 'interior' : 'exterior', tauCr: j.tauCr, tauN: j.tauN, gN: j.gN ?? 0.0075, gU: j.gU ?? 0.03, resid: j.resid ?? 0.2 }), { d, fc: +cm.fc || 30 }); };

  // ---------- builder: drawing → SPEC ----------
  S.buildCustom = (o) => {
    const g = o.g, lib = o.lib, sp = { name: String(o.name || 'specimen').replace(/[^\w\- .]/g, '_'), nodes: [], fix: [], uniax: [], nd: [], sections: [], transf: [], integ: [], elements: [], rigid: [], equal: [], monitors: [], axial: [], view: { lines: [], supports: [], panel: null }, notes: [], case: 'CYCLIC' };
    const err = (m) => { throw new Error(m); };
    if (!g.nodes.length) err('Draw the specimen first: nodes and members (tools above the drawing).');
    const T = {}; g.nodes.forEach((n, i) => { T[n.id] = i + 1; });
    let nt = 1000; const N = (t, x, y) => { sp.nodes.push([t, r6(x), r6(y)]); return t; }, XY = {};
    g.nodes.forEach(n => { XY[T[n.id]] = [n.x, n.y]; });
    const removed = new Set();
    let mt = 0; const matTag = {}; const U = (d) => { sp.uniax.push({ tag: ++mt, type: d.type, args: d.args }); return mt; };
    const M = (name) => { if (matTag[name]) return matTag[name]; const m = byId2(lib.mats, name); if (!m) err(`Material "${name}" is not in the library.`); return (matTag[name] = U(S.matArgs(m))); };
    const byId2 = (a, name) => a.find(x => x.name === name);
    let et = 0; const E = (type, args) => { sp.elements.push({ type, tag: ++et, args }); return et; };
    sp.transf.push({ type: o.pdelta ? 'PDelta' : 'Linear', tag: 1 });
    const secTag = {}, integTag = {};
    const SEC = (name) => { if (secTag[name]) return secTag[name]; const s = byId2(lib.secs, name); if (!s) err(`Section "${name}" is not in the library.`); if (s.type !== 'RC') return null;
      const t = sp.sections.length + 1; sp.sections.push(rcSec(t, +s.b, +s.h, +s.cov, +s.nT | 0, +s.nB | 0, +s.nS | 0, +s.db, M(s.core), M(s.cover), M(s.steel))); return (secTag[name] = t); };
    const INTEG = (st, np) => { const k = st + '_' + np; if (integTag[k]) return integTag[k]; const t = sp.integ.length + 1; sp.integ.push({ type: 'Lobatto', tag: t, sec: st, np }); return (integTag[k] = t); };
    // joints: members attached to the joint node get their end moved to the panel face nodes
    const endOf = {}; const jointInfo = {};
    g.joints.forEach(j => {
      const c = T[j.node]; if (!c) err(`Joint ${j.id}: its node was deleted.`);
      const pn = S.jointPanel(o, j), d = pn.d, [x, y] = XY[c], F = { bottom: [x, y - d.hb / 2], right: [x + d.hc / 2, y], top: [x, y + d.hb / 2], left: [x - d.hc / 2, y] }, ft = {};
      const zl = (j.model || 'BeamColumnJoint') === 'Rotational springs'; if (zl) S.FACES.forEach(f => { F[f] = [x, y]; });   // springs at the joint node (no panel size)
      S.FACES.forEach(f => { ft[f] = N(++nt, F[f][0], F[f][1]); XY[ft[f]] = F[f]; });
      Object.entries(d.faces).forEach(([f, m]) => { endOf[m.id] = endOf[m.id] || {}; endOf[m.id][m.i === j.node ? 'i' : 'j'] = ft[f]; });
      const vol = pn.vol, MM = t => r6(t * vol), model = j.model || 'BeamColumnJoint', jm = j.mats || {}, jr = j.rot || {};
      const panelMat = () => jm.panel ? M(jm.panel) : U({ type: 'Hysteretic', args: [MM(pn.tauCr), r6(pn.gCr), MM(pn.tauN), r6(pn.gN), MM(pn.resid * pn.tauN), r6(pn.gU), MM(-pn.tauCr), r6(-pn.gCr), MM(-pn.tauN), r6(-pn.gN), MM(-pn.resid * pn.tauN), r6(-pn.gU), +(j.pinchX ?? 0.4), +(j.pinchY ?? 0.2), 0, 0, 0] });
      let ele = null;
      const springs = {};
      if (model === 'rigid') S.FACES.forEach(f => sp.rigid.push([c, ft[f]]));
      else if (zl) S.FACES.forEach(f => { if (jr[f]) { sp.equal.push([c, ft[f], 1, 2]); springs[f] = E('zeroLength', [c, ft[f], '-mat', M(jr[f]), '-dir', 3]); } else sp.equal.push([c, ft[f], 1, 2, 3]); });
      else if (model === 'Joint2D') { removed.add(c); ele = E('Joint2D', [ft.bottom, ft.right, ft.top, ft.left, c, ...S.FACES.map(f => jr[f] ? M(jr[f]) : 0), panelMat(), 0]); }
      else {
        removed.add(c); const big = U({ type: 'Elastic', args: [1e9] }), stl = (s) => s && byId2(lib.mats, s.steel) || { fy: 420, fu: 600, Es: 200000, bh: 0.01 };
        const bs = (s, ld, nb, type) => { if (!s || s.type !== 'RC' || !(nb > 0)) return big; const st = stl(s); return U({ type: 'BarSlip', args: [pn.fc, +st.fy, +st.Es, +st.fu || 1.4 * st.fy, r6((+st.bh || 0.01) * st.Es), +s.db, ld, nb, +s.b, +s.h, j.bsFlag || 'Strong', type].concat(!j.bsDamage || j.bsDamage === 'default' ? [] : [j.bsDamage, 'MPa']) }); };
        const sec = f => d.faces[f] && byId2(lib.secs, d.faces[f].sec);
        // beam top bars: the +y face when the member runs away from the joint to the right (local y up), else the −y face
        const beam = (f) => { const s = sec(f), m = d.faces[f]; if (!s) return [big, big]; const away = m.i === j.node ? 1 : -1, toRight = f === 'right' ? 1 : -1, up = away * toRight > 0; const nTop = up ? +s.nT : +s.nB, nBot = up ? +s.nB : +s.nT; return [bs(s, d.hc, nBot, 'beambot'), bs(s, d.hc, nTop, 'beamtop')]; };
        const col = (f) => { const s = sec(f); if (!s) return [big, big]; const n = Math.max(+s.nT, +s.nB); const m = bs(s, d.hb, n, 'column'); return [m, m]; };
        const [b1, b2] = col('bottom'), [r1, r2] = beam('right'), [t1, t2] = col('top'), [l1, l2] = beam('left'), auto = [b1, b2, big, r1, r2, big, t1, t2, big, l1, l2, big];
        ele = E('beamColumnJoint', [ft.bottom, ft.right, ft.top, ft.left, ...S.BCJ_SLOTS.map(([k], i) => jm[k] ? M(jm[k]) : auto[i]), panelMat()]);
      }
      jointInfo[j.id] = { ele, model, vol, ft, springs };
      sp.view.lines.push([F.left[0], F.bottom[1], F.right[0], F.top[1], 'panel']);
      if (zl) sp.notes.push(`${j.id} (rotational springs at the joint node): ${S.FACES.filter(f => d.faces[f]).map(f => `${f} ${jr[f] || 'rigid'}`).join(', ')}.`); else sp.notes.push(`${j.id} (${model}${d.interior ? ', interior' : ', exterior'}): hc = ${d.hc}, hb = ${d.hb} mm, bj = ${r6(pn.bj)} mm; τcr = ${r6(pn.tauCr)} MPa, τn = ${r6(pn.tauN)} MPa (${pn.kN}√f'c), γcr = ${r6(pn.gCr)}, γn = ${pn.gN}, γu = ${pn.gU}.`);
    });
    // members (with optional rotational springs at the ends: equalDOF 1 2 + zeroLength dir 3)
    const memInfo = {};
    g.members.forEach(m => {
      if (!T[m.i] || !T[m.j]) err(`Member ${m.id}: a node was deleted.`);
      let i = (endOf[m.id] && endOf[m.id].i) || T[m.i], j = (endOf[m.id] && endOf[m.id].j) || T[m.j]; const spr = {};
      [['i', 'sI'], ['j', 'sJ']].forEach(([e, k]) => { if (!m[k]) return; const a = e === 'i' ? i : j, d = N(++nt, XY[a][0], XY[a][1]); XY[d] = XY[a]; sp.equal.push([a, d, 1, 2]); spr[e] = E('zeroLength', [a, d, '-mat', M(m[k]), '-dir', 3]); if (e === 'i') i = d; else j = d; });
      const s = byId2(lib.secs, m.sec); if (!s) err(`Member ${m.id}: section "${m.sec}" is not in the library.`);
      const ne = Math.max(1, +m.nEle | 0 || 1), ids = []; let p = i; const [xa, ya] = XY[i], [xb, yb] = XY[j];
      for (let k = 1; k <= ne; k++) { const q = k === ne ? j : N(++nt, xa + (xb - xa) * k / ne, ya + (yb - ya) * k / ne); XY[q] = [xa + (xb - xa) * k / ne, ya + (yb - ya) * k / ne];
        if (s.type === 'RC') { const st = SEC(m.sec), it = INTEG(st, Math.max(3, +m.np | 0 || 5)); ids.push(m.disp ? E('dispBeamColumn', [p, q, 1, it]) : E('forceBeamColumn', [p, q, 1, it, '-iter', 50, 1e-10])); }
        else ids.push(E('elasticBeamColumn', [p, q, +s.A, +s.E, +s.I, 1])); p = q; }
      memInfo[m.id] = { ids, spr, sec: s, np: Math.max(3, +m.np | 0 || 5) };
      sp.view.lines.push([xa, ya, xb, yb, Math.abs(xb - xa) < Math.abs(yb - ya) ? 'col' : 'beam']);
    });
    // walls
    const wallInfo = {};
    g.walls.forEach(w => {
      const ws = byId2(lib.wsecs, w.sec); if (!ws) err(`Wall ${w.id}: wall section "${w.sec}" is not in the library.`);
      const i = T[w.i], j = T[w.j], [xa, ya] = XY[i], [xb, yb] = XY[j], L = Math.hypot(xb - xa, yb - ya), ne = Math.max(1, +w.nEle | 0 || 4), he = L / ne;
      // fibers k1 … km: automatic from lw, lbe, ρ (boundary / web), or the user's table (width, thickness, ρ vertical, concrete, steel per fiber)
      const fib = S.wallFibers(ws), mm = fib.length, wd = fib.map(f => +f.w), rho = fib.map(f => +f.rho), thk = fib.map(f => +f.t || +ws.tw);
      const cB = byId2(lib.mats, ws.concB), ids = []; let p = i;
      const fcW = cB ? +cB.fc || 30 : 30, kH = +ws.kH || r6(S.Ec(fcW) / 2.4 * ws.tw * ws.lw / he);
      let sh, fs = [];
      if (ws.model === 'SFI_MVLEM') { const key = {}; fs = fib.map(f => { const k = [f.conc, f.steel, f.rho].join('|'); if (!key[k]) { const t0 = sp.nd.length + 1, st = M(f.steel); sp.nd.push({ tag: t0, type: 'FSAM', args: [0.0, st, st, M(f.conc), +ws.rhoH, +f.rho, +(ws.nu ?? 0.1), +(ws.alfadow ?? 0.01)] }); key[k] = t0; } return key[k]; }); sp.algo = 'KrylovNewton'; }
      else sh = ws.shearMat ? M(ws.shearMat) : U({ type: 'Elastic', args: [kH] });
      for (let k = 1; k <= ne; k++) { const q = k === ne ? j : N(++nt, xa + (xb - xa) * k / ne, ya + (yb - ya) * k / ne);
        ids.push(ws.model === 'SFI_MVLEM' ? E('SFI_MVLEM', [p, q, mm, +ws.cR, '-thick', ...thk, '-width', ...wd, '-mat', ...fs])
          : E('MVLEM', [0.0, p, q, mm, +ws.cR, '-thick', ...thk, '-width', ...wd, '-rho', ...rho, '-matConcrete', ...fib.map(f => M(f.conc)), '-matSteel', ...fib.map(f => M(f.steel)), '-matShear', sh])); p = q; }
      wallInfo[w.id] = { ids, model: ws.model, mm }; sp.view.lines.push([xa, ya, xb, yb, 'wall']);
      if (ws.model !== 'SFI_MVLEM') sp.notes.push(`${w.id}: MVLEM, ${mm} fibers${ws.custom ? ' (user table)' : ''}, shear spring ${ws.shearMat ? 'material ' + ws.shearMat : `kH = ${kH} N/mm per element (G·tw·lw/h)`}, c = ${ws.cR}.`);
    });
    // springs to the ground: new fixed node + zeroLength
    const sprInfo = {};
    g.springs.forEach(s => { const a = T[s.node]; if (!a) err(`Spring ${s.id}: its node was deleted.`); const d = N(++nt, XY[a][0], XY[a][1]); sp.fix.push([d, 1, 1, 1]); sprInfo[s.id] = E('zeroLength', [d, a, '-mat', M(s.mat), '-dir', +s.dof || 3]); });
    // nodes of the drawing (not the ones replaced by a joint element)
    g.nodes.forEach(n => { const t = T[n.id]; if (!removed.has(t)) sp.nodes.unshift([t, r6(n.x), r6(n.y)]); });
    const chk = (id, what) => { if (removed.has(T[id])) err(`${what} at node ${id}, which is inside a ${'joint panel'}: put it on a member end node instead.`); };
    Object.entries(g.supports).forEach(([id, f]) => { if (!T[id] || !f || !f.some(Boolean)) return; chk(id, 'Support'); sp.fix.push([T[id], ...f.map(v => v ? 1 : 0)]); sp.view.supports.push([XY[T[id]][0], XY[T[id]][1], f[2] ? 'fixed' : (f[0] && f[1]) ? 'pin' : 'roller']); });
    if (!sp.fix.length) err('Add supports (Support tool).');
    g.loads.forEach(l => { if (!T[l.node]) return; chk(l.node, 'Load'); sp.axial.push([T[l.node], r6(+l.fx * 1000 || 0), r6(+l.fy * 1000 || 0)]); });
    if (!g.control || !T[g.control.node]) err('Place the actuator (Actuator tool): the control node and direction of the cyclic displacement.');
    chk(g.control.node, 'Actuator'); sp.control = { node: T[g.control.node], dof: +g.control.dof || 1 };
    const ys = Object.keys(g.supports).filter(id => T[id] && g.supports[id].some(Boolean)).map(id => byId(g.nodes, id).y), yc = byId(g.nodes, g.control.node).y;
    const H = +o.Hd || Math.abs(yc - Math.min(...ys)) || 1000;
    // monitoring points
    const mon = (name, kind, extra, unit) => sp.monitors.push(Object.assign({ name, kind, unit }, extra));
    g.monitors.forEach((q, k) => {
      const nm = q.name || `${q.type} ${k + 1}`;
      if (q.type === 'disp' && T[q.node]) mon(nm, 'disp', { node: T[q.node], dof: +q.dof || 1 }, +q.dof === 3 ? 'rad' : 'mm');
      else if (q.type === 'lvdt' && T[q.node] && T[q.node2]) { const a = byId(g.nodes, q.node), b = byId(g.nodes, q.node2), L = Math.hypot(b.x - a.x, b.y - a.y) || 1; mon(nm, 'rel', { node: T[q.node], node2: T[q.node2], e: [(b.x - a.x) / L, (b.y - a.y) / L] }, 'mm'); }
      else if (q.type === 'reac') { const ns = String(q.nodes || '').split(/[\s,;]+/).filter(id => T[id]).map(id => T[id]); if (ns.length) mon(nm, 'reac', { nodes: ns, dof: +q.dof || 1, f: +q.dof === 3 ? 1e-6 : 1e-3 }, +q.dof === 3 ? 'kNm' : 'kN'); }
      else if (q.type === 'force' && memInfo[q.member]) { const mi = memInfo[q.member], ej = q.end === 'j', c = { N: 0, V: 1, M: 2 }[q.comp || 'M']; mon(nm, 'ele', { ele: ej ? mi.ids[mi.ids.length - 1] : mi.ids[0], resp: ['localForce'], idx: c + (ej ? 3 : 0), f: (c === 2 ? 1e-6 : 1e-3) * (ej ? 1 : -1) }, c === 2 ? 'kNm' : 'kN'); }
      else if (q.type === 'strain' && memInfo[q.member] && memInfo[q.member].sec.type === 'RC') { const mi = memInfo[q.member], ej = q.end === 'j'; mon(nm, 'ele', { ele: ej ? mi.ids[mi.ids.length - 1] : mi.ids[0], resp: ['section', ej ? mi.np : 1, 'fiber', +q.y || 0, 0.0, 'stressStrain'], idx: q.stress ? 0 : 1 }, q.stress ? 'MPa' : 'strain'); }
      else if (q.type === 'panel' && jointInfo[q.joint] && jointInfo[q.joint].ele) { const ji = jointInfo[q.joint], bcj = ji.model !== 'Joint2D', tau = q.q === 'tau';
        mon(nm, 'ele', { ele: ji.ele, resp: bcj ? ['shearPanel', 'stressStrain'] : ['defoANDforce'], idx: bcj ? (tau ? 0 : 1) : (tau ? 9 : 4), f: tau ? r6(1 / ji.vol) : 1 }, tau ? 'MPa' : 'rad'); }
      else if (q.type === 'jspring' && jointInfo[q.joint]) { const ji = jointInfo[q.joint], k = q.slot || 'right', frc = !!q.force;
        if (ji.model === 'BeamColumnJoint') { const sl = k === 'panel' ? ['panel', '', 'shearPanel'] : S.BCJ_SLOTS.find(x => x[0] === k); if (sl) mon(nm, 'ele', { ele: ji.ele, resp: [sl[2], 'stressStrain'], idx: frc ? 0 : 1 }, frc ? 'N' : 'mm'); }
        else if (ji.model === 'Joint2D') { const i = S.FACES.indexOf(k); if (i >= 0) mon(nm, 'ele', { ele: ji.ele, resp: ['defoANDforce'], idx: frc ? 5 + i : i, f: frc ? 1e-6 : 1 }, frc ? 'kNm' : 'rad'); }
        else if (ji.springs[k]) mon(nm, 'ele', { ele: ji.springs[k], resp: ['material', 1, 'stressStrain'], idx: frc ? 0 : 1, f: frc ? 1e-6 : 1 }, frc ? 'kNm' : 'rad'); }
      else if (q.type === 'slip' && jointInfo[q.joint] && jointInfo[q.joint].model === 'BeamColumnJoint') { const r = { bottom: 'node1BarSlip', right: 'node2BarSlip', top: 'node3BarSlip', left: 'node4BarSlip' }[q.face || 'right'], v = ['bottom', 'top'].includes(q.face) ? (q.bars === 'B' ? 'L' : 'R') : (q.bars === 'B' ? 'B' : 'T');
        mon(nm, 'ele', { ele: jointInfo[q.joint].ele, resp: [r + v, 'stressStrain'], idx: 1 }, 'mm'); }
      else if (q.type === 'spring') { const e = sprInfo[q.spring] || (memInfo[q.member] && memInfo[q.member].spr[q.end || 'i']); if (e) mon(nm, 'ele', { ele: e, resp: ['material', 1, 'stressStrain'], idx: q.force ? 0 : 1, f: q.force ? 1e-6 : 1 }, q.force ? 'kNm (or kN·1000)' : 'rad'); }
      else if (q.type === 'wall' && wallInfo[q.wall]) { const wi = wallInfo[q.wall], sfi = wi.model === 'SFI_MVLEM';
        if (q.q === 'curv') mon(nm, 'ele', { ele: wi.ids[0], resp: ['Curvature'], idx: 0, f: 1000 }, '1/m');
        else mon(nm, 'ele', { ele: wi.ids[0], resp: sfi ? ['ShearDef'] : ['Shear_Force_Deformation'], idx: 0 }, 'mm'); }
    });
    mon('Actuator force (kN)', 'lambda', { f: 1e-3 }, 'kN'); mon('Drift (%)', 'disp', { node: sp.control.node, dof: sp.control.dof, f: r6(100 / H) }, '%');
    const pth = S.path(o, H); sp.path = pth ? pth.v : []; sp.dense = !!(pth && pth.dense); sp.steps = +o.steps || 800; sp.H = H;
    sp.nodes.sort((a, b) => a[0] - b[0]);
    return sp;
  };

  // ---------- template → editable drawing ----------
  S.toCustom = (t0) => {
    const t = Object.assign(S.defaults(t0.type), t0), o = S.defaults('custom'), g = o.g, lib = o.lib;
    ['fc', 'fy', 'fu', 'Es', 'bh', 'K', 'ftR', 'protocol', 'target', 'd0', 'pfac', 'punit', 'pfirst', 'ptable', 'phist', 'steps', 'exp', 'expD', 'expF', 'flipD', 'flipF'].forEach(k => { o[k] = t[k]; });
    o.name = t.name + ' (drawn)'; lib.mats.forEach(m => { if (/Concrete|CM/.test(m.model)) Object.assign(m, { fc: t.fc, ftR: t.ftR }, m.K > 1 ? { K: t.K } : {}); if (/Steel/.test(m.model)) Object.assign(m, { fy: t.fy, fu: t.fu, Es: t.Es, bh: t.bh }); });
    const nd = (id, x, y) => { g.nodes.push({ id, x, y }); return id; };
    if (t.type === 'column') { lib.secs[0] = { name: 'Column', type: 'RC', b: t.b, h: t.h, cov: t.cov, nT: t.nT, nB: t.nB, nS: t.nS, db: t.db, core: 'Core concrete', cover: 'Cover concrete', steel: 'Rebar' };
      nd('N1', 0, 0); nd('N2', 0, t.L); g.members.push({ id: 'F1', i: 'N1', j: 'N2', sec: 'Column', nEle: t.nEle, np: t.np }); g.supports.N1 = [1, 1, 1]; g.control = { node: 'N2', dof: 1 }; if (t.P) g.loads.push({ node: 'N2', fx: 0, fy: -t.P });
      g.monitors.push({ type: 'reac', name: 'Base moment (kNm)', nodes: 'N1', dof: 3 }, { type: 'strain', name: 'Strain, bar +y face (base)', member: 'F1', end: 'i', y: t.h / 2 - t.cov }); o.pdelta = t.pdelta; }
    if (t.type === 'joint') { const ext = t.jtype === 'exterior';
      lib.secs[0] = { name: 'Column', type: 'RC', b: t.bc, h: t.hc, cov: t.covC, nT: t.nC, nB: t.nC, nS: 0, db: t.dbC, core: 'Core concrete', cover: 'Cover concrete', steel: 'Rebar' };
      lib.secs[1] = { name: 'Beam', type: 'RC', b: t.bb, h: t.hb, cov: t.covB, nT: t.nT, nB: t.nB, nS: 0, db: t.dbB, core: 'Core concrete', cover: 'Cover concrete', steel: 'Rebar' };
      nd('N1', 0, -t.Hc / 2); nd('N2', 0, 0); nd('N3', 0, t.Hc / 2); nd('N4', t.Lb, 0); if (!ext) nd('N5', -t.Lb, 0);
      g.members.push({ id: 'F1', i: 'N1', j: 'N2', sec: 'Column', nEle: t.nEle }, { id: 'F2', i: 'N2', j: 'N3', sec: 'Column', nEle: t.nEle }, { id: 'F3', i: 'N2', j: 'N4', sec: 'Beam', nEle: t.nEle }); if (!ext) g.members.push({ id: 'F4', i: 'N5', j: 'N2', sec: 'Beam', nEle: t.nEle });
      g.joints.push({ id: 'J1', node: 'N2', model: t.jmodel, bj: t.bj, tauCr: t.tauCr, tauN: t.tauN, gN: t.gN, gU: t.gU, resid: t.resid, pinchX: t.pinchX, pinchY: t.pinchY, bsFlag: t.bsFlag, bsDamage: t.bsDamage });
      g.supports.N1 = [1, 1, 0]; g.supports.N4 = [0, 1, 0]; if (!ext) g.supports.N5 = [0, 1, 0]; g.control = { node: 'N3', dof: 1 }; if (t.P) g.loads.push({ node: 'N3', fx: 0, fy: -t.P });
      if (t.jmodel !== 'rigid') g.monitors.push({ type: 'panel', name: 'Panel γ', joint: 'J1', q: 'gamma' }, { type: 'panel', name: 'Panel τ (MPa)', joint: 'J1', q: 'tau' });
      g.monitors.push({ type: 'reac', name: 'Beam reaction right (kN)', nodes: 'N4', dof: 2 }, { type: 'force', name: 'Beam moment at column face (kNm)', member: 'F3', end: 'i', comp: 'M' }); }
    if (t.type === 'wall') { const W = lib.wsecs[0]; Object.assign(W, { name: 'Wall', model: t.wmodel, lw: t.lw, tw: t.tw, lbe: t.lbe, rhoB: t.rhoB, rhoW: t.rhoW, rhoH: t.rhoH, m: t.m, cR: t.cR, kH: t.kH, nu: t.nu, alfadow: t.alfadow },
        t.wmodel === 'SFI_MVLEM' ? { concB: 'Wall boundary (CM)', concW: 'Wall concrete (CM)', steel: 'Wall rebar (MPF)' } : { concB: 'Core concrete', concW: 'Cover concrete', steel: 'Rebar' });
      nd('N1', 0, 0); nd('N2', 0, t.H); g.walls.push({ id: 'W1', i: 'N1', j: 'N2', sec: 'Wall', nEle: t.nEle }); g.supports.N1 = [1, 1, 1]; g.control = { node: 'N2', dof: 1 }; if (t.P) g.loads.push({ node: 'N2', fx: 0, fy: -t.P });
      g.monitors.push({ type: 'reac', name: 'Base moment (kNm)', nodes: 'N1', dof: 3 }, { type: 'wall', name: 'Shear deformation, base (mm)', wall: 'W1', q: 'shear' }); }
    return o;
  };

  // ---------- drawing editor ----------
  S.TOOLS = [['select', 'Select'], ['node', 'Node'], ['frame', 'Frame'], ['wall', 'Wall'], ['joint', 'Joint panel'], ['support', 'Support'], ['spring', 'Spring'], ['load', 'Load'], ['actuator', 'Actuator'], ['lvdt', 'LVDT']];
  S.editor = (o, changed) => {
    const h = OS.h, D = OS.Dlg, g = o.g, lib = o.lib;
    const st = { tool: 'select', sel: null, first: null, sup: 'fixed', jmodel: 'BeamColumnJoint', spDof: 3, ld: -500, act: 1, mouse: null, view: null, libKind: 'mats', libSel: 0 };
    const cv = h('canvas', { width: 820, height: 600, style: { width: '100%', border: '1px solid #ccd3dc', borderRadius: '4px', cursor: 'crosshair', background: '#fff' }, tabindex: 0 });
    const props = h('div'), libBox = h('div'), monBox = h('div'), hint = h('div', { class: 'small muted' });
    const fit = () => { const xs = g.nodes.map(n => n.x), ys = g.nodes.map(n => n.y); if (!xs.length) { st.view = { sc: 0.15, ox: cv.width / 2, oy: cv.height * 0.85 }; return; }
      const x0 = Math.min(...xs) - 400, x1 = Math.max(...xs) + 400, y0 = Math.min(...ys) - 400, y1 = Math.max(...ys) + 400, sc = Math.min(cv.width / (x1 - x0), cv.height / (y1 - y0));
      st.view = { sc, ox: cv.width / 2 - (x0 + x1) / 2 * sc, oy: cv.height / 2 + (y0 + y1) / 2 * sc }; };
    const W2S = (x, y) => [st.view.ox + x * st.view.sc, st.view.oy - y * st.view.sc], S2W = (X, Y) => [(X - st.view.ox) / st.view.sc, (st.view.oy - Y) / st.view.sc];
    const snap = v => { const gr = +o.grid || 50; return Math.round(v / gr) * gr; };
    const nodeAt = (X, Y, tol = 9) => g.nodes.find(n => { const [a, b] = W2S(n.x, n.y); return Math.hypot(a - X, b - Y) <= tol; });
    const segD = (X, Y, a, b) => { const [x1, y1] = W2S(a.x, a.y), [x2, y2] = W2S(b.x, b.y), dx = x2 - x1, dy = y2 - y1, L2 = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((X - x1) * dx + (Y - y1) * dy) / L2)); return Math.hypot(X - x1 - t * dx, Y - y1 - t * dy); };
    const hit = (X, Y) => { const n = nodeAt(X, Y); if (n) { const j = g.joints.find(q => q.node === n.id); if (j && st.tool === 'select' && st.preferJoint) return { k: 'joint', o: j }; return { k: 'node', o: n }; }
      const sp = g.springs.find(s => { const nn = byId(g.nodes, s.node); if (!nn) return false; const [a, b] = W2S(nn.x, nn.y); return Math.hypot(a - 12 - X, b + 12 - Y) < 9; }); if (sp) return { k: 'spring', o: sp };
      const jn = g.joints.find(j => { const nn = byId(g.nodes, j.node); if (!nn) return false; const d = S.jointDims(o, j), [a, b] = W2S(nn.x, nn.y), w = j.model === 'Rotational springs' ? 22 : Math.max(10, d.hc / 2 * st.view.sc), hh = j.model === 'Rotational springs' ? 22 : Math.max(10, d.hb / 2 * st.view.sc); return Math.abs(X - a) <= w && Math.abs(Y - b) <= hh; }); if (jn) return { k: 'joint', o: jn };
      let best = null, bd = 8; g.members.forEach(m => { const a = byId(g.nodes, m.i), b = byId(g.nodes, m.j); if (!a || !b) return; const d = segD(X, Y, a, b); if (d < bd) { bd = d; best = { k: 'member', o: m }; } });
      g.walls.forEach(w => { const a = byId(g.nodes, w.i), b = byId(g.nodes, w.j); if (!a || !b) return; const ws = byId2(lib.wsecs, w.sec), half = Math.max(8, (ws ? ws.lw : 600) / 2 * st.view.sc); const d = segD(X, Y, a, b); if (d < Math.max(bd, half)) { bd = d; best = { k: 'wall', o: w }; } });
      return best; };
    const byId2 = (a, name) => a.find(x => x.name === name);
    const getNode = (X, Y) => { const n = nodeAt(X, Y); if (n) return n; const [x, y] = S2W(X, Y), nn = { id: nextId(g.nodes, 'N'), x: snap(x), y: snap(y) }; const ex = g.nodes.find(q => q.x === nn.x && q.y === nn.y); if (ex) return ex; g.nodes.push(nn); return nn; };
    const draw = () => {
      if (!st.view) fit(); const c = cv.getContext('2d'), Wd = cv.width, Hd = cv.height; c.fillStyle = '#fff'; c.fillRect(0, 0, Wd, Hd);
      const gr = +o.grid || 50; let step = gr; while (step * st.view.sc < 8) step *= 2; const [wx0, wy1] = S2W(0, 0), [wx1, wy0] = S2W(Wd, Hd);
      c.strokeStyle = '#eef1f5'; c.lineWidth = 1; c.beginPath(); for (let x = Math.floor(wx0 / step) * step; x <= wx1; x += step) { const [X] = W2S(x, 0); c.moveTo(X, 0); c.lineTo(X, Hd); } for (let y = Math.floor(wy0 / step) * step; y <= wy1; y += step) { const [, Y] = W2S(0, y); c.moveTo(0, Y); c.lineTo(Wd, Y); } c.stroke();
      const [ax, ay] = W2S(0, 0); c.strokeStyle = '#cfd6df'; c.beginPath(); c.moveTo(ax, 0); c.lineTo(ax, Hd); c.moveTo(0, ay); c.lineTo(Wd, ay); c.stroke();
      const isSel = (k, ob) => st.sel && st.sel.k === k && st.sel.o === ob;
      g.walls.forEach(w => { const a = byId(g.nodes, w.i), b = byId(g.nodes, w.j); if (!a || !b) return; const ws = byId2(lib.wsecs, w.sec) || { lw: 600, lbe: 100 }, [x1, y1] = W2S(a.x, a.y), [x2, y2] = W2S(b.x, b.y), L = Math.hypot(x2 - x1, y2 - y1) || 1, nx = -(y2 - y1) / L, ny = (x2 - x1) / L, hw = ws.lw / 2 * st.view.sc;
        c.fillStyle = isSel('wall', w) ? '#ffe3a3' : '#e3ebf6'; c.beginPath(); c.moveTo(x1 + nx * hw, y1 + ny * hw); c.lineTo(x2 + nx * hw, y2 + ny * hw); c.lineTo(x2 - nx * hw, y2 - ny * hw); c.lineTo(x1 - nx * hw, y1 - ny * hw); c.closePath(); c.fill(); c.strokeStyle = '#456'; c.stroke();
        if (ws.lw && ws.tw) { const fb = S.wallFibers(ws); let acc = -ws.lw / 2; c.strokeStyle = '#8fa3bd'; fb.forEach(f => { const xm = (acc + f.w / 2) * st.view.sc; acc += f.w; c.lineWidth = Math.max(1, Math.min(4, 2 * f.rho / 0.01)); c.beginPath(); c.moveTo(x1 - nx * xm, y1 - ny * xm); c.lineTo(x2 - nx * xm, y2 - ny * xm); c.stroke(); }); c.lineWidth = 1; }
        c.fillStyle = '#345'; c.font = '11px sans-serif'; c.fillText(`${w.id} ${ws.name || ''}`, (x1 + x2) / 2 + hw + 4, (y1 + y2) / 2); });
      g.members.forEach(m => { const a = byId(g.nodes, m.i), b = byId(g.nodes, m.j); if (!a || !b) return; const s = byId2(lib.secs, m.sec), [x1, y1] = W2S(a.x, a.y), [x2, y2] = W2S(b.x, b.y);
        c.strokeStyle = isSel('member', m) ? '#e8590c' : s && s.type === 'Elastic' ? '#888' : '#1f4e8c'; c.lineWidth = isSel('member', m) ? 6 : 4; c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke(); c.lineWidth = 1;
        [['sI', x1, y1, x2, y2], ['sJ', x2, y2, x1, y1]].forEach(([k, xa, ya, xb, yb]) => { if (!m[k]) return; const L = Math.hypot(xb - xa, yb - ya) || 1, px = xa + (xb - xa) / L * 12, py = ya + (yb - ya) / L * 12; c.strokeStyle = '#2b8a3e'; c.lineWidth = 2; c.beginPath(); c.arc(px, py, 5, 0, 7); c.stroke(); c.lineWidth = 1; });
        c.fillStyle = '#1f4e8c'; c.font = '11px sans-serif'; c.fillText(`${m.id}${s ? ' ' + s.name : ''}`, (x1 + x2) / 2 + 6, (y1 + y2) / 2 - 4); });
      g.joints.forEach(j => { const n = byId(g.nodes, j.node); if (!n) return; const d = S.jointDims(o, j), [X, Y] = W2S(n.x, n.y), w = d.hc * st.view.sc, hh = d.hb * st.view.sc;
        if (j.model === 'Rotational springs') { const off = { bottom: [0, 1], right: [1, 0], top: [0, -1], left: [-1, 0] }; c.strokeStyle = isSel('joint', j) ? '#e8590c' : '#2b8a3e'; c.lineWidth = 2;
          S.FACES.forEach(f => { if (!d.faces[f]) return; const [ox, oy] = off[f], cx = X + ox * 13, cy = Y + oy * 13; c.beginPath(); for (let t = 0; t < 4 * Math.PI; t += 0.3) { const r = 1 + t * 0.45; c.lineTo(cx + r * Math.cos(t), cy + r * Math.sin(t)); } c.stroke(); });
          c.lineWidth = 1; c.fillStyle = '#2b8a3e'; c.font = '11px sans-serif'; c.fillText(`${j.id} springs`, X + 20, Y - 16); return; }
        c.fillStyle = j.model === 'rigid' ? 'rgba(120,120,120,.85)' : j.model === 'Joint2D' ? 'rgba(242,184,75,.9)' : 'rgba(240,140,60,.9)'; c.fillRect(X - w / 2, Y - hh / 2, w, hh); c.strokeStyle = isSel('joint', j) ? '#e8590c' : '#333'; c.lineWidth = isSel('joint', j) ? 3 : 1; c.strokeRect(X - w / 2, Y - hh / 2, w, hh); c.lineWidth = 1;
        c.fillStyle = '#222'; c.font = '11px sans-serif'; c.fillText(`${j.id} ${j.model}`, X + w / 2 + 4, Y - hh / 2 - 2);
        if (j.model === 'Joint2D' && j.rot) { const fp = { bottom: [0, hh / 2], right: [w / 2, 0], top: [0, -hh / 2], left: [-w / 2, 0] }; c.strokeStyle = '#2b8a3e'; c.lineWidth = 2;
          S.FACES.forEach(f => { if (!j.rot[f]) return; const cx = X + fp[f][0], cy = Y + fp[f][1]; c.beginPath(); for (let t = 0; t < 4 * Math.PI; t += 0.3) { const r = 1 + t * 0.45; c.lineTo(cx + r * Math.cos(t), cy + r * Math.sin(t)); } c.stroke(); }); c.lineWidth = 1; } });
      Object.entries(g.supports).forEach(([id, f]) => { const n = byId(g.nodes, id); if (!n || !f || !f.some(Boolean)) return; const [X, Y] = W2S(n.x, n.y); c.strokeStyle = '#333'; c.lineWidth = 1.3; c.beginPath();
        if (f[2]) { c.moveTo(X - 18, Y + 2); c.lineTo(X + 18, Y + 2); for (let i = -16; i <= 16; i += 8) { c.moveTo(X + i, Y + 2); c.lineTo(X + i - 6, Y + 9); } }
        else if (f[0] && f[1]) { c.moveTo(X, Y); c.lineTo(X - 8, Y + 13); c.lineTo(X + 8, Y + 13); c.closePath(); }
        else if (f[1]) { c.moveTo(X, Y); c.lineTo(X - 8, Y + 13); c.lineTo(X + 8, Y + 13); c.closePath(); c.moveTo(X - 11, Y + 17); c.lineTo(X + 11, Y + 17); }
        else { c.moveTo(X, Y); c.lineTo(X - 13, Y - 8); c.lineTo(X - 13, Y + 8); c.closePath(); c.moveTo(X - 17, Y - 11); c.lineTo(X - 17, Y + 11); } c.stroke(); c.lineWidth = 1; });
      g.springs.forEach(s => { const n = byId(g.nodes, s.node); if (!n) return; const [X, Y] = W2S(n.x, n.y); c.strokeStyle = isSel('spring', s) ? '#e8590c' : '#2b8a3e'; c.lineWidth = 2; c.beginPath(); for (let i = 0; i < 4; i++) c.lineTo(X - 4 - i * 3, Y + (i % 2 ? 6 : -6) + 0); c.stroke();
        c.beginPath(); c.arc(X - 12, Y - 12, 6, 0, 5.2); c.stroke(); c.lineWidth = 1; c.fillStyle = '#2b8a3e'; c.font = '10px sans-serif'; c.fillText(`${s.id} ${['', 'x', 'y', 'θ'][+s.dof || 3]}`, X - 30, Y - 20); });
      g.loads.forEach(l => { const n = byId(g.nodes, l.node); if (!n) return; const [X, Y] = W2S(n.x, n.y), fx = +l.fx || 0, fy = +l.fy || 0, L = Math.hypot(fx, fy) || 1, ux = fx / L, uy = -fy / L;
        c.strokeStyle = '#2b8a3e'; c.fillStyle = '#2b8a3e'; c.lineWidth = 2.2; c.beginPath(); c.moveTo(X - ux * 46, Y - uy * 46); c.lineTo(X - ux * 8, Y - uy * 8); c.stroke(); c.beginPath(); c.moveTo(X - ux * 4, Y - uy * 4); c.lineTo(X - ux * 14 - uy * 5, Y - uy * 14 + ux * 5); c.lineTo(X - ux * 14 + uy * 5, Y - uy * 14 - ux * 5); c.fill(); c.lineWidth = 1;
        c.font = '11px sans-serif'; c.fillText(`${r6(L)} kN`, X - ux * 46 + 6, Y - uy * 46); });
      if (g.control) { const n = byId(g.nodes, g.control.node); if (n) { const [X, Y] = W2S(n.x, n.y), v = +g.control.dof === 2; c.strokeStyle = '#d9480f'; c.fillStyle = '#d9480f'; c.lineWidth = 2.5; c.beginPath();
        if (!v) { c.moveTo(X - 70, Y); c.lineTo(X - 10, Y); c.stroke(); c.beginPath(); c.moveTo(X - 6, Y); c.lineTo(X - 17, Y - 6); c.lineTo(X - 17, Y + 6); c.fill(); c.font = '11px sans-serif'; c.textAlign = 'right'; c.fillText('actuator ±Δx', X - 74, Y + 4); c.textAlign = 'left'; }
        else { c.moveTo(X, Y - 70); c.lineTo(X, Y - 10); c.stroke(); c.beginPath(); c.moveTo(X, Y - 6); c.lineTo(X - 6, Y - 17); c.lineTo(X + 6, Y - 17); c.fill(); c.font = '11px sans-serif'; c.fillText('actuator ±Δy', X + 6, Y - 60); } c.lineWidth = 1; } }
      g.monitors.filter(q => q.type === 'lvdt').forEach(q => { const a = byId(g.nodes, q.node), b = byId(g.nodes, q.node2); if (!a || !b) return; const [x1, y1] = W2S(a.x, a.y), [x2, y2] = W2S(b.x, b.y); c.strokeStyle = '#7048e8'; c.setLineDash([5, 4]); c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke(); c.setLineDash([]); c.fillStyle = '#7048e8'; c.font = '10px sans-serif'; c.fillText(q.name || 'LVDT', (x1 + x2) / 2 + 4, (y1 + y2) / 2 + 12); });
      g.nodes.forEach(n => { const [X, Y] = W2S(n.x, n.y); c.fillStyle = isSel('node', n) || (st.first && st.first.id === n.id) ? '#e8590c' : '#111'; c.beginPath(); c.arc(X, Y, 3.5, 0, 7); c.fill(); c.font = '10px sans-serif'; c.fillStyle = '#555'; c.fillText(n.id, X + 5, Y + 12); });
      if (st.first && st.mouse) { const [X, Y] = W2S(st.first.x, st.first.y); c.strokeStyle = '#e8590c'; c.setLineDash([4, 4]); c.beginPath(); c.moveTo(X, Y); c.lineTo(st.mouse[0], st.mouse[1]); c.stroke(); c.setLineDash([]); }
      if (st.mouse) { const [x, y] = S2W(st.mouse[0], st.mouse[1]); c.fillStyle = '#667'; c.font = '11px sans-serif'; c.fillText(`x = ${snap(x)}  y = ${snap(y)} mm (grid ${o.grid || 50})`, 8, Hd - 8); }
    };
    const HINT = { select: 'Click an object to edit it on the right; Delete key removes it. Drag with the right mouse button or Shift to pan, wheel to zoom.', node: 'Click to place nodes (snapped to the grid).', frame: 'Click the start and end points (nodes are created or reused). The section is chosen on the right.', wall: 'Click the bottom and top of the wall.',
      joint: 'Click the node where beams and columns meet: a panel hc × hb is placed and the member ends move to its faces.', support: 'Click a node to give it the chosen support (click again with "free" to remove).', spring: 'Click a node: a zero-length spring to the ground (fixed node) with the chosen material and direction. Member-end rotational springs: select the member.', load: 'Click a node: constant load (kN, negative = down / left) applied before the cyclic loading.', actuator: 'Click the node where the actuator pushes / pulls (one per specimen).', lvdt: 'Click two nodes: a displacement transducer between them (relative displacement along the gauge).' };
    const tb = h('div', { class: 'btns', style: { flexWrap: 'wrap', alignItems: 'center', gap: '4px' } });
    const opt = h('span', { style: { display: 'inline-flex', gap: '4px', alignItems: 'center' } });
    const sel = (vals, cur, on) => { const s = h('select', { onchange: e => on(e.target.value) }, ...vals.map(v => Array.isArray(v) ? h('option', { value: v[0] }, v[1]) : h('option', { value: v }, v))); s.value = cur; return s; };
    const toolBar = () => { tb.innerHTML = ''; S.TOOLS.forEach(([k, l]) => tb.append(h('button', { class: 'btn' + (st.tool === k ? ' pri' : ''), onclick: () => { st.tool = k; st.first = null; toolBar(); draw(); } }, l)));
      opt.innerHTML = '';
      if (st.tool === 'frame') opt.append(h('span', { class: 'small' }, 'section'), sel(lib.secs.map(s => s.name), st.sec || (lib.secs[0] || {}).name, v => { st.sec = v; }));
      if (st.tool === 'wall') opt.append(h('span', { class: 'small' }, 'wall section'), sel(lib.wsecs.map(s => s.name), st.wsec || (lib.wsecs[0] || {}).name, v => { st.wsec = v; }));
      if (st.tool === 'joint') opt.append(sel(S.JMODELS_DRAW, st.jmodel, v => { st.jmodel = v; }));
      if (st.tool === 'support') opt.append(sel([['fixed', 'fixed'], ['pin', 'pin'], ['rollerY', 'roller (vertical support)'], ['rollerX', 'roller (horizontal support)'], ['free', 'free']], st.sup, v => { st.sup = v; }));
      if (st.tool === 'spring') opt.append(sel(lib.mats.map(m => m.name), st.spMat || 'Rotational spring', v => { st.spMat = v; }), sel([[3, 'rotation θ'], [1, 'x'], [2, 'y']], st.spDof, v => { st.spDof = +v; }));
      if (st.tool === 'load') opt.append(h('span', { class: 'small' }, 'Fy'), h('input', { type: 'number', value: st.ld, style: { width: '80px' }, onchange: e => { st.ld = +e.target.value; } }), h('span', { class: 'small' }, 'kN'));
      if (st.tool === 'actuator') opt.append(sel([[1, 'horizontal (x)'], [2, 'vertical (y)']], st.act, v => { st.act = +v; }));
      tb.append(opt, h('span', { class: 'small', style: { marginLeft: '8px' } }, 'grid'), h('input', { type: 'number', value: o.grid || 50, style: { width: '60px' }, onchange: e => { o.grid = Math.max(1, +e.target.value || 50); draw(); } }), h('span', { class: 'small' }, 'mm'),
        h('button', { class: 'btn', onclick: () => { fit(); draw(); } }, 'Fit'));
      hint.textContent = HINT[st.tool]; };
    const SUP = { fixed: [1, 1, 1], pin: [1, 1, 0], rollerY: [0, 1, 0], rollerX: [1, 0, 0], free: [0, 0, 0] };
    const commit = () => { draw(); propsPanel(); monPanel(); changed && changed(); };
    const del = () => { const s = st.sel; if (!s) return; const rm = (a, x) => { const i = a.indexOf(x); if (i >= 0) a.splice(i, 1); };
      if (s.k === 'node') { const id = s.o.id; rm(g.nodes, s.o); g.members = g.members.filter(m => m.i !== id && m.j !== id); g.walls = g.walls.filter(w => w.i !== id && w.j !== id); g.joints = g.joints.filter(j => j.node !== id); g.springs = g.springs.filter(x => x.node !== id); g.loads = g.loads.filter(l => l.node !== id); delete g.supports[id]; if (g.control && g.control.node === id) g.control = null; g.monitors = g.monitors.filter(q => q.node !== id && q.node2 !== id); }
      if (s.k === 'member') rm(g.members, s.o); if (s.k === 'wall') rm(g.walls, s.o); if (s.k === 'joint') rm(g.joints, s.o); if (s.k === 'spring') rm(g.springs, s.o);
      st.sel = null; commit(); };
    cv.addEventListener('mousedown', e => {
      const r = cv.getBoundingClientRect(), X = (e.clientX - r.left) * cv.width / r.width, Y = (e.clientY - r.top) * cv.height / r.height; cv.focus();
      if (e.button === 2 || e.shiftKey || e.button === 1) { e.preventDefault(); const x0 = e.clientX, y0 = e.clientY, ox = st.view.ox, oy = st.view.oy, k = cv.width / r.width;
        const mv = ev => { st.view.ox = ox + (ev.clientX - x0) * k; st.view.oy = oy + (ev.clientY - y0) * k; draw(); }, up = () => { removeEventListener('mousemove', mv); removeEventListener('mouseup', up); }; addEventListener('mousemove', mv); addEventListener('mouseup', up); return; }
      const t = st.tool;
      if (t === 'select') { st.sel = hit(X, Y); draw(); propsPanel(); return; }
      if (t === 'node') { getNode(X, Y); return commit(); }
      if (t === 'frame' || t === 'wall' || t === 'lvdt') { const n = t === 'lvdt' ? nodeAt(X, Y) : getNode(X, Y); if (!n) return;
        if (!st.first) { st.first = n; draw(); return; } if (n.id === st.first.id) return;
        if (t === 'frame') { const m = { id: nextId(g.members, 'F'), i: st.first.id, j: n.id, sec: st.sec || (lib.secs[0] || {}).name, nEle: 2, np: 5 }; g.members.push(m); st.sel = { k: 'member', o: m }; }
        else if (t === 'wall') { const a = st.first, b = n, lo = a.y <= b.y ? a : b, hi = lo === a ? b : a, w = { id: nextId(g.walls, 'W'), i: lo.id, j: hi.id, sec: st.wsec || (lib.wsecs[0] || {}).name, nEle: 4 }; g.walls.push(w); st.sel = { k: 'wall', o: w }; }
        else g.monitors.push({ type: 'lvdt', name: `LVDT ${st.first.id}-${n.id} (mm)`, node: st.first.id, node2: n.id });
        st.first = t === 'frame' ? n : null; if (t === 'frame') st.first = null; return commit(); }
      const n = nodeAt(X, Y); if (!n) return;
      if (t === 'joint') { if (g.joints.some(j => j.node === n.id)) return; const j = { id: nextId(g.joints, 'J'), node: n.id, model: st.jmodel, gN: 0.0075, gU: 0.03, resid: 0.2, pinchX: 0.4, pinchY: 0.2, bsFlag: 'Strong', bsDamage: 'default' }; g.joints.push(j); st.sel = { k: 'joint', o: j };
        if (j.model !== 'rigid') g.monitors.push({ type: 'panel', name: `${j.id} panel γ`, joint: j.id, q: 'gamma' }, { type: 'panel', name: `${j.id} panel τ (MPa)`, joint: j.id, q: 'tau' }); }
      if (t === 'support') { if (st.sup === 'free') delete g.supports[n.id]; else g.supports[n.id] = SUP[st.sup].slice(); }
      if (t === 'spring') { const s = { id: nextId(g.springs, 'S'), node: n.id, mat: st.spMat || 'Rotational spring', dof: st.spDof }; g.springs.push(s); st.sel = { k: 'spring', o: s }; }
      if (t === 'load') { const l = g.loads.find(q => q.node === n.id); if (l) l.fy = st.ld; else g.loads.push({ node: n.id, fx: 0, fy: st.ld }); st.sel = { k: 'node', o: n }; }
      if (t === 'actuator') g.control = { node: n.id, dof: st.act };
      commit();
    });
    cv.addEventListener('contextmenu', e => e.preventDefault());
    cv.addEventListener('mousemove', e => { const r = cv.getBoundingClientRect(); st.mouse = [(e.clientX - r.left) * cv.width / r.width, (e.clientY - r.top) * cv.height / r.height]; draw(); });
    cv.addEventListener('mouseleave', () => { st.mouse = null; draw(); });
    cv.addEventListener('wheel', e => { e.preventDefault(); const r = cv.getBoundingClientRect(), X = (e.clientX - r.left) * cv.width / r.width, Y = (e.clientY - r.top) * cv.height / r.height, [wx, wy] = S2W(X, Y), f = e.deltaY < 0 ? 1.15 : 1 / 1.15; st.view.sc *= f; st.view.ox = X - wx * st.view.sc; st.view.oy = Y + wy * st.view.sc; draw(); }, { passive: false });
    cv.addEventListener('keydown', e => { if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); del(); } if (e.key === 'Escape') { st.first = null; st.tool = 'select'; toolBar(); draw(); } });
    // properties of the selected object
    const propsPanel = () => {
      props.innerHTML = ''; const s = st.sel; if (!s) { props.append(h('div', { class: 'small muted' }, 'Nothing selected. Pick the Select tool and click an object.')); return; }
      const ob = s.o, on = () => commit(), F = [];
      if (s.k === 'node') { const sup = g.supports[ob.id] || [0, 0, 0], ld = g.loads.find(l => l.node === ob.id), tmp = { x: ob.x, y: ob.y, ux: !!sup[0], uy: !!sup[1], rz: !!sup[2], fx: ld ? ld.fx : 0, fy: ld ? ld.fy : 0 };
        props.append(h('h4', {}, `Node ${ob.id}`), D.form(tmp, [['x', 'x', 'num', 'mm'], ['y', 'y', 'num', 'mm'], ['ux', 'Restrain x', 'check'], ['uy', 'Restrain y', 'check'], ['rz', 'Restrain rotation', 'check'], ['fx', 'Constant load Fx', 'num', 'kN'], ['fy', 'Constant load Fy (− = down)', 'num', 'kN']], () => {
          ob.x = +tmp.x; ob.y = +tmp.y; const f = [tmp.ux ? 1 : 0, tmp.uy ? 1 : 0, tmp.rz ? 1 : 0]; if (f.some(Boolean)) g.supports[ob.id] = f; else delete g.supports[ob.id];
          const l = g.loads.find(q => q.node === ob.id); if (+tmp.fx || +tmp.fy) { if (l) Object.assign(l, { fx: +tmp.fx, fy: +tmp.fy }); else g.loads.push({ node: ob.id, fx: +tmp.fx, fy: +tmp.fy }); } else if (l) g.loads.splice(g.loads.indexOf(l), 1); on(); })); }
      if (s.k === 'member') { props.append(h('h4', {}, `Frame ${ob.id} (${ob.i} → ${ob.j})`), D.form(ob, [['sec', 'Section', 'select', () => lib.secs.map(x => x.name)], ['nEle', 'Elements', 'num'], ['np', 'Integration points', 'num'], ['disp', 'Displacement-based element', 'check'],
        ['sI', 'Rotational spring at i (material)', 'select', () => [''].concat(lib.mats.map(x => x.name))], ['sJ', 'Rotational spring at j (material)', 'select', () => [''].concat(lib.mats.map(x => x.name))]], on)); }
      if (s.k === 'wall') props.append(h('h4', {}, `Wall ${ob.id} (${ob.i} → ${ob.j})`), D.form(ob, [['sec', 'Wall section', 'select', () => lib.wsecs.map(x => x.name)], ['nEle', 'Elements along the wall', 'num']], on));
      if (s.k === 'spring') props.append(h('h4', {}, `Spring ${ob.id} at ${ob.node} (to the ground)`), D.form(ob, [['mat', 'Material', 'select', () => lib.mats.map(x => x.name)], ['dof', 'Direction', 'select', ['3', '1', '2']]], on), h('div', { class: 'small muted' }, 'Direction 1 = x, 2 = y, 3 = rotation. The material force is in N (1, 2) or N·mm (3).'));
      if (s.k === 'joint') { const pn = S.jointPanel(o, ob), d = pn.d, P = x => x.model === 'BeamColumnJoint' || x.model === 'Joint2D', zl = ob.model === 'Rotational springs';
        props.append(h('h4', {}, `Joint ${ob.id} at ${ob.node} — ${d.interior ? 'interior' : 'exterior'} (${Object.keys(d.faces).join(', ') || 'no members'})`), D.form(ob, [['model', 'Joint model', 'select', S.JMODELS_DRAW], ['hc', `Panel width hc (auto ${d.hc})`, 'num', 'mm', x => x.model !== 'Rotational springs'], ['hb', `Panel height hb (auto ${d.hb})`, 'num', 'mm', x => x.model !== 'Rotational springs'], ['bj', `Effective width bj (auto ${r6(pn.bj)})`, 'num', 'mm', P],
          ['tauCr', `τcr (auto ${r6(pn.tauCr)})`, 'num', 'MPa', P], ['tauN', `τn (auto ${r6(pn.tauN)} = ${pn.kN}√f'c)`, 'num', 'MPa', P], ['gN', 'γ at peak', 'num', 'rad', P], ['gU', 'γ at residual', 'num', 'rad', P], ['resid', 'Residual / τn', 'num', '', P],
          ['pinchX', 'Pinching X', 'num', '', P], ['pinchY', 'Pinching Y', 'num', '', P], ['bsFlag', 'Bar slip bond', 'select', ['Strong', 'Weak'], x => x.model === 'BeamColumnJoint'], ['bsDamage', 'Bar slip damage', 'select', ['default', 'Damage1', 'Damage2', 'NoDamage'], x => x.model === 'BeamColumnJoint']], on));
        // manual springs: any library material replaces the automatic one (empty = automatic, or rigid for interface rotational springs)
        const mats = () => [''].concat(lib.mats.map(x => x.name)), MF = [];
        if (P(ob)) MF.push(['mats.panel', 'Shear panel spring (moment N·mm vs γ)', 'select', mats]);
        if (ob.model === 'Joint2D' || zl) S.FACES.forEach(f => MF.push([`rot.${f}`, `${f[0].toUpperCase() + f.slice(1)} face — rotational spring (N·mm/rad)${d.faces[f] ? '' : ' (no member on this face)'}`, 'select', mats]));
        if (ob.model === 'BeamColumnJoint') S.BCJ_SLOTS.forEach(([k, l]) => MF.push([`mats.${k}`, l, 'select', mats]));
        if (MF.length) { const fm = D.form(ob, MF, on);
          fm.querySelectorAll('select').forEach((sl, i) => { const op = [...sl.options].find(x => x.value === ''); if (op) { op.textContent = MF[i] && /^rot\./.test(MF[i][0]) ? '(rigid)' : '(automatic)'; if (sl.selectedIndex < 0 || !sl.value) op.selected = true; } });
          props.append(h('details', { open: true }, h('summary', {}, h('b', {}, 'Springs of this joint (pick a library material, or keep automatic / rigid)')), fm)); }
        props.append(h('div', { class: 'small muted' }, zl ? 'Rotational springs (zero length): every member meeting at the node is joined to it by a rotational spring, translations tied with equalDOF; a face without a material is rigid. Make the spring materials in the library (Hysteretic, ElasticPP, Elastic …) in N·mm/rad.'
          : `Panel spring: moment = τ·bj·hc·hb vs γ (Hysteretic). τcr = 0.29√f'c, γcr = τcr/G (G = Ec/2.4), τn per ACI 318M-19 Table 18.8.4.3 (1.2√f'c with beams on two opposite faces, 1.0√f'c otherwise); γ values and pinching are starting values to calibrate. BarSlip uses the attached members' sections (bars, diameter, size) and steel; anchorage = hc for beam bars, hb for column bars. Interface springs are rigid unless a material is chosen.`)); }
      props.append(h('div', { class: 'btns' }, h('button', { class: 'btn', onclick: del }, 'Delete selected')));
    };
    // libraries
    const libPanel = () => {
      libBox.innerHTML = ''; const K = { mats: ['Materials', S.MATMODELS], secs: ['Frame sections', null], wsecs: ['Wall sections', null] }, list = lib[st.libKind], it = list[st.libSel] || list[0];
      const kSel = sel([['mats', 'Materials'], ['secs', 'Frame sections'], ['wsecs', 'Wall sections']], st.libKind, v => { st.libKind = v; st.libSel = 0; libPanel(); });
      const iSel = sel(list.map((x, i) => [i, x.name]), String(st.libSel), v => { st.libSel = +v; libPanel(); });
      const add = () => { const base = st.libKind === 'mats' ? { name: nextName(list, 'Material'), model: 'Elastic', E: 1e6 } : st.libKind === 'secs' ? Object.assign({}, lib.secs[0] || S.libDefaults().secs[0], { name: nextName(list, 'Section') }) : Object.assign({}, lib.wsecs[0] || S.libDefaults().wsecs[0], { name: nextName(list, 'Wall') }); list.push(base); st.libSel = list.length - 1; libPanel(); changed && changed(); };
      const rmB = () => { if (list.length < 2) return; list.splice(st.libSel, 1); st.libSel = 0; libPanel(); commit(); };
      libBox.append(h('div', { class: 'btns', style: { alignItems: 'center', flexWrap: 'wrap' } }, kSel, iSel, h('button', { class: 'btn', onclick: add }, '+ add'), h('button', { class: 'btn', onclick: rmB }, 'Delete')));
      if (!it) return; const old = it.name, on = (k) => { if (k === 'name' && old !== it.name) rename(st.libKind, old, it.name); libPanel(); commit(); };
      const mats = () => lib.mats.map(x => x.name);
      let F;
      if (st.libKind === 'mats') { const lab = { fc: ["f'c", 'MPa'], K: ['Confinement factor K'], ftR: ["Tensile strength / f'c"], fy: ['fy', 'MPa'], fu: ['fu', 'MPa'], Es: ['Es', 'MPa'], bh: ['Hardening ratio b'], E: ['E / stiffness', 'MPa, N/mm or N·mm/rad'], s1: ['Force 1', 'N or N·mm'], e1: ['Deformation 1'], s2: ['Force 2'], e2: ['Deformation 2'], s3: ['Force 3'], e3: ['Deformation 3'], pinchX: ['Pinching X'], pinchY: ['Pinching Y'] };
        F = [['name', 'Name', 'text'], ['model', 'Model', 'select', S.MATMODELS], ...S.matFields(it).map(k => [k, lab[k][0], 'num', lab[k][1] || ''])]; }
      else if (st.libKind === 'secs') F = [['name', 'Name', 'text'], ['type', 'Type', 'select', ['RC', 'Elastic']], ...(it.type === 'RC' ? [['b', 'Width b (out of plane)', 'num', 'mm'], ['h', 'Depth h (in plane, local y)', 'num', 'mm'], ['cov', 'Cover to bar centre', 'num', 'mm'], ['nT', 'Bars on +y face', 'num'], ['nB', 'Bars on −y face', 'num'], ['nS', 'Intermediate bars per side', 'num'], ['db', 'Bar diameter', 'num', 'mm'], ['core', 'Core concrete', 'select', mats], ['cover', 'Cover concrete', 'select', mats], ['steel', 'Reinforcement', 'select', mats]]
        : [['E', 'E', 'num', 'MPa'], ['A', 'A', 'num', 'mm²'], ['I', 'I', 'num', 'mm⁴']])];
      else F = [['name', 'Name', 'text'], ['model', 'Model', 'select', S.WMODELS], ['lw', 'Length lw', 'num', 'mm'], ['tw', 'Thickness tw', 'num', 'mm'], ['lbe', 'Boundary element length', 'num', 'mm'], ['rhoB', 'Vertical ratio, boundary'], ['rhoW', 'Vertical ratio, web'], ['rhoH', 'Horizontal ratio', 'num', '', x => x.model === 'SFI_MVLEM'], ['m', 'Macro-fibers m', 'num'], ['cR', 'Rotation centre c', 'num'],
        ['concB', 'Boundary concrete', 'select', mats], ['concW', 'Web concrete', 'select', mats], ['steel', 'Reinforcement', 'select', mats], ['shearMat', 'Shear spring kH material (empty = elastic kH)', 'select', () => [''].concat(mats()), x => x.model === 'MVLEM'], ['kH', 'Elastic kH (empty = G·tw·lw/h)', 'num', 'N/mm', x => x.model === 'MVLEM' && !x.shearMat], ['custom', 'Set each fiber k1 … km by hand', 'check'], ['nu', 'FSAM ν', 'num', '', x => x.model === 'SFI_MVLEM'], ['alfadow', 'FSAM αdow', 'num', '', x => x.model === 'SFI_MVLEM']].map(f => f.length === 2 ? [f[0], f[1], 'num'] : f);
      const lf = D.form(it, F, on); lf.querySelectorAll('select').forEach(sl => { const op = [...sl.options].find(x => x.value === ''); if (op) { op.textContent = '(elastic kH)'; if (sl.selectedIndex < 0 || !sl.value) op.selected = true; } }); libBox.append(lf);
      if (st.libKind === 'wsecs' && it.custom) { if (!Array.isArray(it.fibers) || !it.fibers.length) it.fibers = S.wallFibers(Object.assign({}, it, { custom: false }));
        const tb2 = h('table', { class: 't', style: { fontSize: '12px' } }, h('tr', {}, ...['k', 'width (mm)', 'thickness (mm)', 'ρ vertical', 'concrete', 'steel', ''].map(x => h('th', {}, x))));
        const num = (f, k) => h('input', { type: 'number', step: 'any', value: f[k], style: { width: '70px' }, onchange: e => { f[k] = +e.target.value; commit(); } });
        const ms = (f, k) => { const s2 = h('select', { onchange: e => { f[k] = e.target.value; commit(); } }, ...lib.mats.map(x => h('option', { value: x.name }, x.name))); s2.value = f[k]; return s2; };
        it.fibers.forEach((f, i) => tb2.append(h('tr', {}, h('td', {}, 'k' + (i + 1)), h('td', {}, num(f, 'w')), h('td', {}, num(f, 't')), h('td', {}, num(f, 'rho')), h('td', {}, ms(f, 'conc')), h('td', {}, ms(f, 'steel')), h('td', {}, h('button', { class: 'btn', onclick: () => { it.fibers.splice(i, 1); libPanel(); commit(); } }, '×')))));
        const sumW = it.fibers.reduce((a, f) => a + (+f.w || 0), 0);
        libBox.append(h('div', { class: 'small' }, `Fibers from the left edge; total width ${r6(sumW)} mm${Math.abs(sumW - it.lw) > 0.5 ? ` (wall length lw = ${it.lw} mm)` : ''}. Each fiber is a vertical spring: concrete and steel (area = width × thickness × ρ).`), tb2,
          h('div', { class: 'btns' }, h('button', { class: 'btn', onclick: () => { it.fibers.push(Object.assign({}, it.fibers[it.fibers.length - 1] || { w: 100, t: it.tw, rho: it.rhoW, conc: it.concW, steel: it.steel })); libPanel(); commit(); } }, '+ fiber'),
            h('button', { class: 'btn', onclick: () => { it.fibers = S.wallFibers(Object.assign({}, it, { custom: false })); libPanel(); commit(); } }, 'Reset from lw / lbe / ρ'))); }
      if (st.libKind === 'wsecs' && it.model === 'SFI_MVLEM') libBox.append(h('div', { class: 'small muted' }, 'SFI_MVLEM needs ConcreteCM concrete and SteelMPF steel (FSAM panels).'));
    };
    const nextName = (a, p) => { let k = a.length + 1; while (a.some(x => x.name === `${p} ${k}`)) k++; return `${p} ${k}`; };
    const rename = (kind, a, b) => { if (kind === 'mats') { lib.secs.forEach(s => ['core', 'cover', 'steel'].forEach(k => { if (s[k] === a) s[k] = b; })); lib.wsecs.forEach(s => ['concB', 'concW', 'steel'].forEach(k => { if (s[k] === a) s[k] = b; })); g.members.forEach(m => ['sI', 'sJ'].forEach(k => { if (m[k] === a) m[k] = b; })); g.springs.forEach(s => { if (s.mat === a) s.mat = b; }); }
      if (kind === 'secs') g.members.forEach(m => { if (m.sec === a) m.sec = b; }); if (kind === 'wsecs') g.walls.forEach(w => { if (w.sec === a) w.sec = b; }); };
    // monitoring points
    const MT = [['disp', 'Node displacement / rotation'], ['lvdt', 'LVDT between two nodes'], ['reac', 'Reaction (load cell)'], ['force', 'Member end force'], ['strain', 'Fiber strain / stress (strain gauge)'], ['panel', 'Joint panel γ or τ'], ['jspring', 'Joint spring (any spring of a joint)'], ['slip', 'Bar slip (BeamColumnJoint)'], ['spring', 'Spring deformation / force'], ['wall', 'Wall shear deformation / curvature']];
    const nm = { type: 'disp', dof: '1', end: 'i', comp: 'M', q: 'gamma', face: 'right', bars: 'T', y: 0 };
    const monPanel = () => {
      monBox.innerHTML = ''; const tbl = h('table', { class: 't', style: { fontSize: '12px' } }, h('tr', {}, h('th', {}, 'Name'), h('th', {}, 'Type'), h('th', {}, '')));
      g.monitors.forEach((q, i) => { const inp = h('input', { type: 'text', value: q.name || '', style: { width: '100%', textAlign: 'left' }, onchange: e => { q.name = e.target.value; changed && changed(); } }); tbl.append(h('tr', {}, h('td', { style: { textAlign: 'left' } }, inp), h('td', { class: 'l', style: { textAlign: 'left', fontFamily: 'inherit' } }, (MT.find(t => t[0] === q.type) || [, q.type])[1]), h('td', {}, h('button', { class: 'btn', onclick: () => { g.monitors.splice(i, 1); commit(); } }, '×')))); });
      const N_ = () => g.nodes.map(n => n.id), Mm = () => g.members.map(m => m.id), J_ = () => g.joints.map(j => j.id), W_ = () => g.walls.map(w => w.id), Sp = () => g.springs.map(s => s.id);
      const f = D.form(nm, [['type', 'New monitoring point', 'select', MT.map(t => t[0])], ['node', 'Node', 'select', N_, x => ['disp', 'lvdt'].includes(x.type)], ['node2', 'Second node', 'select', N_, x => x.type === 'lvdt'], ['dof', 'Direction', 'select', ['1', '2', '3'], x => ['disp', 'reac'].includes(x.type)], ['nodes', 'Nodes (comma separated)', 'textE', null, x => x.type === 'reac'],
        ['member', 'Member', 'select', Mm, x => ['force', 'strain'].includes(x.type) || (x.type === 'spring' && !x.spring)], ['end', 'End', 'select', ['i', 'j'], x => ['force', 'strain', 'spring'].includes(x.type)], ['comp', 'Component', 'select', ['M', 'V', 'N'], x => x.type === 'force'], ['y', 'Fiber position y (local, mm)', 'num', 'mm', x => x.type === 'strain'], ['stress', 'Stress instead of strain', 'check', null, x => x.type === 'strain'],
        ['joint', 'Joint', 'select', J_, x => ['panel', 'slip', 'jspring'].includes(x.type)], ['slot', 'Spring', 'select', x => { const jj = byId(g.joints, x.joint || J_()[0]); return jj && jj.model === 'BeamColumnJoint' ? S.BCJ_SLOTS.map(q => q[0]).concat(['panel']) : S.FACES; }, x => x.type === 'jspring'], ['force', 'Force / moment instead of deformation', 'check', null, x => ['jspring', 'spring'].includes(x.type)], ['q', 'Quantity', 'select', ['gamma', 'tau'], x => x.type === 'panel'], ['face', 'Face', 'select', ['right', 'left', 'top', 'bottom'], x => x.type === 'slip'], ['bars', 'Bars (T/B = top/bottom; L/R for column faces)', 'select', ['T', 'B'], x => x.type === 'slip'],
        ['spring', 'Spring to ground (empty = member-end spring)', 'select', () => [''].concat(Sp()), x => x.type === 'spring'], ['wall', 'Wall', 'select', W_, x => x.type === 'wall'], ['q2', 'Quantity', 'select', ['shear', 'curv'], x => x.type === 'wall'], ['name', 'Name', 'textE']]);
      monBox.append(tbl, f, h('div', { class: 'btns' }, h('button', { class: 'btn', onclick: () => { const q = Object.assign({}, nm); if (q.type === 'wall') q.q = q.q2 || 'shear'; ['node', 'node2', 'member', 'joint', 'wall'].forEach(k => { if (q[k] == null) q[k] = ({ node: N_, node2: N_, member: Mm, joint: J_, wall: W_ })[k]()[0]; });
        if (!q.name) q.name = `${(MT.find(t => t[0] === q.type) || [])[1]} ${q.node || q.member || q.joint || q.wall || q.spring || ''}`.trim(); g.monitors.push(q); nm.name = ''; commit(); } }, '+ Add monitoring point')),
        h('div', { class: 'small muted' }, 'Actuator force and drift are always recorded. Every monitor is recorded at every step and can be plotted against any other and exported to CSV / Excel.'));
    };
    const el = h('div', { style: { border: '1px solid #dde3ea', borderRadius: '6px', padding: '8px', margin: '6px 0 12px' } }, tb, hint,
      h('div', { style: { display: 'grid', gridTemplateColumns: 'minmax(420px,3fr) minmax(300px,2fr)', gap: '12px', marginTop: '6px' } }, h('div', {}, cv),
        h('div', { style: { maxHeight: '560px', overflow: 'auto' } }, h('h4', { style: { marginTop: 0 } }, 'Properties'), props, h('h4', {}, 'Library — materials and sections'), libBox)),
      h('details', { open: true }, h('summary', {}, h('b', {}, 'Monitoring points')), monBox));
    toolBar(); propsPanel(); libPanel(); monPanel(); setTimeout(() => { fit(); draw(); }, 0);
    el.redraw = draw; el.state = st; el.canvas = cv;
    return el;
  };
})(typeof window !== 'undefined' ? window : globalThis);
