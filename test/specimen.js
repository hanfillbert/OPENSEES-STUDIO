// Laboratory specimen 2D (V3): model builder for column, beam–column joint (BeamColumnJoint / Joint2D / rigid), wall (MVLEM / SFI_MVLEM).
// Structure checks always; with OpenSeesPy installed, a short cyclic run of each model (set SPEC_RUN=0 to skip).
global.window = globalThis;
require('../src/model.js'); const OS = globalThis.OS; require('../src/labtest.js'); require('../src/specimen.js'); require('../src/specimen_edit.js');
const fs = require('fs'), path = require('path'), cp = require('child_process'), S = OS.Spec;
OS.SPECIMEN_PY = fs.readFileSync(path.join(__dirname, '../src/specimen.py'), 'utf8');
let fail = 0; const ok = (c, m) => { if (!c) { fail++; console.log('FAIL', m); } else console.log('ok  ', m); };
const near = (a, b, t, m) => ok(Math.abs(a - b) <= t, `${m}: ${a} ≈ ${b}`);
const B = o => S.build(Object.assign(S.defaults(o.type), o));
// panel backbone, interior joint, f'c = 30 MPa: τcr = 0.29√30, τn = 1.2√30 (ACI 318M-19 Table 18.8.4.3), volume bj·hc·hb
const pn = S.panel(S.defaults('joint')); near(pn.tauCr, 0.29 * Math.sqrt(30), 1e-9, 'τcr'); near(pn.tauN, 1.2 * Math.sqrt(30), 1e-9, 'τn interior'); near(pn.vol, 400 * 400 * 500, 1e-6, 'panel volume (bj = min(bc, bb + hc))');
near(S.panel(Object.assign(S.defaults('joint'), { jtype: 'exterior' })).tauN, Math.sqrt(30), 1e-9, 'τn exterior'); near(pn.gCr, pn.tauCr / (4700 * Math.sqrt(30) / 2.4), 1e-12, 'γcr = τcr/G');
// beamColumnJoint: 4 nodes + 13 materials; BarSlip with 12 arguments (default damage) or 14 (damage + unit)
const j = B({ type: 'joint' }), bcj = j.elements.find(e => e.type === 'beamColumnJoint');
ok(bcj && bcj.args.length === 17 && bcj.args.slice(0, 4).join() === '11,12,13,14', 'beamColumnJoint: node order bottom, right, top, left + 13 materials');
const bs = j.uniax.filter(u => u.type === 'BarSlip'); ok(bs.length === 3 && bs.every(u => u.args.length === 12), 'BarSlip: column, beam top, beam bottom (12 args)');
ok(B({ type: 'joint', bsDamage: 'Damage1' }).uniax.filter(u => u.type === 'BarSlip').every(u => u.args.slice(-2).join() === 'Damage1,MPa'), 'BarSlip damage + MPa unit');
const pm = j.uniax.find(u => u.type === 'Hysteretic'); near(pm.args[2], pn.tauN * pn.vol, 1e-5 * pn.tauN * pn.vol, 'panel moment at peak = τn·volume');
const j2 = B({ type: 'joint', jmodel: 'Joint2D' }).elements.find(e => e.type === 'Joint2D'); ok(j2 && j2.args[4] === 10 && j2.args.length === 11, 'Joint2D: new centre node 10, 4 rigid interfaces + panel');
const jr = B({ type: 'joint', jmodel: 'rigid' }); ok(jr.rigid.length === 4 && jr.nodes.some(n => n[0] === 10), 'rigid joint: 4 rigid links from the centre');
ok(B({ type: 'joint', jtype: 'exterior' }).fix.length === 2, 'exterior joint: pin + one beam roller');
// wall
const w = B({ type: 'wall' }), mv = w.elements[0]; ok(mv.type === 'MVLEM' && mv.args[3] === 8 && w.elements.length === 6, 'MVLEM: 8 fibers, 6 elements');
const wid = mv.args.slice(mv.args.indexOf('-width') + 1, mv.args.indexOf('-rho')); near(wid.reduce((a, b) => a + b, 0), 1200, 1e-6, 'MVLEM widths add up to lw');
near(w.uniax.find(u => u.type === 'Elastic').args[0], 4700 * Math.sqrt(30) / 2.4 * 150 * 1200 / 400, 10, 'kH = G·tw·lw/h');
const sf = B({ type: 'wall', wmodel: 'SFI_MVLEM' }); ok(sf.nd.length === 2 && sf.nd.every(n => n.type === 'FSAM') && sf.algo === 'KrylovNewton', 'SFI_MVLEM: FSAM boundary + web, KrylovNewton');
// protocol at the control point: ACI 374.1 to 3.5 % drift of 1500 mm = 52.5 mm
const c = B({ type: 'column' }); near(Math.max(...c.path.map(Math.abs)), 52.5, 1e-9, 'column path max (mm)'); ok(c.path[0] > 0, 'first half-cycle push');
ok(S.script(c).includes('"elements"') && !S.script(c).includes('__SPEC_JSON__'), 'script embeds the specimen');
// drawn specimens (free editor): a template converted to a drawing gives the same OpenSees model size and the same control / height
for (const o of [{ type: 'column' }, { type: 'joint' }, { type: 'joint', jmodel: 'Joint2D' }, { type: 'joint', jmodel: 'rigid' }, { type: 'joint', jtype: 'exterior' }, { type: 'wall' }]) {
  const t = Object.assign(S.defaults(o.type), o), a = S.build(t), b = S.build(S.toCustom(t));
  ok(a.nodes.length === b.nodes.length && a.elements.length === b.elements.length && a.H === b.H && JSON.stringify(a.path) === JSON.stringify(b.path) && a.elements.map(e => e.type).sort().join() === b.elements.map(e => e.type).sort().join(), `drawing from template ${o.type} ${o.jmodel || o.jtype || ''}: same model`);
}
{ const o = S.defaults('custom'), g = o.g; let err = ''; try { S.build(o); } catch (e) { err = e.message; } ok(/Draw/.test(err), 'empty drawing: clear message');
  g.nodes.push({ id: 'N1', x: 0, y: 0 }, { id: 'N2', x: 0, y: 1500 }); g.members.push({ id: 'F1', i: 'N1', j: 'N2', sec: 'Column 400x400', nEle: 1, sI: 'Rotational spring' }); g.supports.N1 = [1, 1, 1];
  try { S.build(o); } catch (e) { err = e.message; } ok(/actuator/i.test(err), 'missing actuator: clear message');
  g.control = { node: 'N2', dof: 1 }; g.monitors.push({ type: 'spring', member: 'F1', end: 'i', name: 'rot' }, { type: 'lvdt', node: 'N1', node2: 'N2', name: 'L' });
  const sp = S.build(o); ok(sp.equal.length === 1 && sp.elements.some(e => e.type === 'zeroLength' && e.args.includes('-dir')) && sp.H === 1500, 'member-end rotational spring: equalDOF 1 2 + zeroLength dir 3');
  ok(sp.monitors.some(m => m.name === 'rot' && m.resp[0] === 'material') && sp.monitors.some(m => m.kind === 'rel'), 'spring and LVDT monitors');
  g.joints.push({ id: 'J1', node: 'N2', model: 'BeamColumnJoint' }); try { S.build(o); err = ''; } catch (e) { err = e.message; } ok(/joint panel/.test(err), 'actuator inside a BeamColumnJoint panel is refused with a message'); }
// manual springs (V3): joint springs from the library, zero-length rotational springs at the joint node, MVLEM fibers and shear spring
{ const o = S.toCustom(S.defaults('joint')); o.lib.mats.push({ name: 'P', model: 'Elastic', E: 1e10 }, { name: 'Sl', model: 'Elastic', E: 2e5 });
  const j = o.g.joints[0]; j.mats = { panel: 'P', right_T: 'Sl' }; let sp = S.build(o), e = sp.elements.find(x => x.type === 'beamColumnJoint'), tag = n => sp.uniax.findIndex(u => u.type === 'Elastic' && u.args[0] === n) + 1;
  ok(e.args[4 + 4] === tag(2e5) && e.args[16] === tag(1e10), 'BeamColumnJoint: library materials in slot right_T (Mat5) and panel (Mat13)');
  j.model = 'Joint2D'; j.rot = { left: 'Rotational spring', right: 'Rotational spring' }; sp = S.build(o); e = sp.elements.find(x => x.type === 'Joint2D'); ok(e.args[5] === 0 && e.args[6] > 0 && e.args[7] === 0 && e.args[8] > 0, 'Joint2D: interface springs right / left from the library, others rigid');
  j.model = 'Rotational springs'; sp = S.build(o); ok(sp.elements.filter(x => x.type === 'zeroLength').length === 2 && sp.equal.filter(q => q.length === 5).length === 2 && sp.equal.filter(q => q.length === 4).length === 2, 'rotational springs at the joint node: 2 zeroLength + 2 rigid faces');
  const w = S.toCustom(S.defaults('wall')), ws = w.lib.wsecs[0]; ws.custom = true; ws.fibers = [{ w: 600, t: 150, rho: 0.03, conc: 'Core concrete', steel: 'Rebar' }, { w: 600, t: 200, rho: 0.01, conc: 'Cover concrete', steel: 'Rebar' }]; ws.shearMat = 'Rotational spring';
  const mv = S.build(w).elements[0].args; ok(mv[3] === 2 && mv.slice(mv.indexOf('-thick') + 1, mv.indexOf('-width')).join() === '150,200' && mv[mv.length - 1] > 0, 'MVLEM: user fiber table (m = 2, thickness per fiber) and shear spring material'); }
// short runs with OpenSees
const hasOps = process.env.SPEC_RUN !== '0' && cp.spawnSync('python3', ['-c', 'import openseespy.opensees'], { stdio: 'ignore' }).status === 0;
if (hasOps) {
  const dir = fs.mkdtempSync('/tmp/spec_test_');
  const runs = [['column', { type: 'column' }], ['BCJ', { type: 'joint' }], ['Joint2D', { type: 'joint', jmodel: 'Joint2D' }], ['rigid', { type: 'joint', jmodel: 'rigid' }], ['MVLEM', { type: 'wall' }]];
  runs.push(['drawn joint', S.toCustom(Object.assign(S.defaults('joint'), { jtype: 'exterior' }))]);
  for (const [n, o] of runs) {
    const sp = B(Object.assign({}, o, { protocol: 'table', punit: 'drift%', ptable: '0.25 1\n0.5 1\n1.0 1', steps: 120 })), f = path.join(dir, n + '.py'); fs.writeFileSync(f, S.script(sp));
    cp.spawnSync('python3', [f], { stdio: 'ignore', timeout: 300000 }); let r = null; try { r = JSON.parse(fs.readFileSync(f.replace(/\.py$/, '_results.json'), 'utf8')); } catch (e) { /* */ }
    const cs = r && r.cases.CYCLIC; ok(cs && cs.ok && Math.abs(Math.max(...cs.curve.disp.map(Math.abs)) - sp.H * 0.01 / 1000) < 1e-6 && Math.max(...cs.curve.shear) > 0 && Math.min(...cs.curve.shear) < 0, `${n}: OpenSees run to ±1 % drift (${cs ? cs.msg + ', Fmax ' + Math.max(...cs.curve.shear).toFixed(1) + ' kN' : 'no results'})`);
    if (cs) ok(Object.values(cs.mon.series).every(v => v.length === cs.curve.disp.length && v.every(isFinite)), `${n}: monitoring points recorded every step`);
  }
} else console.log('skip OpenSees runs (OpenSeesPy not installed or SPEC_RUN=0)');
console.log(fail ? `${fail} FAILED` : 'all passed'); process.exit(fail ? 1 : 0);
