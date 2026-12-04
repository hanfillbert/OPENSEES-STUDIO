// X1: masonry infill equivalent struts — ASCE 41-17 width, openings (Asteris et al. 2012), bed-joint sliding cap, partial height (short column).
global.window = globalThis;
for (const f of ['model', 'geom', 'matlib', 'hinge', 'analysis']) require('../src/' + f + '.js');
const OS = globalThis.OS; OS.h = () => null; OS.Dlg = {};
for (const f of ['combogen', 'sectools', 'design', 'tables', 'tables2']) require('../src/' + f + '.js');
const assert = require('assert'), near = (a, b, tol, w) => assert(Math.abs(a - b) <= tol, `${w}: ${a} vs ${b}`);
const mk = (o = {}) => {
  const M = OS.templateModel({ nx: 1, ny: 1, ns: 1, walls: 'none', slab: 'none' });
  M.shellSections.push(Object.assign({ name: 'Bata', kind: 'Wall', model: 'Infill', t: 150, mat: M.materials.find(m => m.type === 'Concrete').name, fm: 4, masonry: 'Clay brick (Em = 550 f′m)', em: 0, eu: 0.008 }, o));
  const xs = [...new Set(M.nodes.map(n => n.x))].sort((a, b) => a - b), z1 = Math.max(...M.nodes.map(n => n.z)), N = (x, z) => OS.getNode(M, x, 0, z);
  OS.addArea(M, [N(xs[0], 0), N(xs[1], 0), N(xs[1], z1), N(xs[0], z1)], 'Bata', 'Wall');
  return { M, L: xs[1] - xs[0], H: z1 };
};
// ---- full panel: hand calculation
const { M, L, H } = mk(), a = OS.buildAnalysis(OS.clone(M)), s = a.infills[0];
assert.strictEqual(a.infills.length, 2, 'two struts');
const col = M.frames.find(f => f.kind === 'Column'), cs = M.frameSections.find(x => x.name === col.sec), cm = M.materials.find(x => x.name === cs.mat);
const bm = M.frames.find(f => f.kind === 'Beam'), bsec = M.frameSections.find(x => x.name === bm.sec);
const Linf = L - cs.h / 1000, hinf = H - bsec.h / 1000 / 2, th = Math.atan2(hinf, Linf), rinf = Math.hypot(Linf, hinf);
const Ic = Math.min(OS.secProps(cs).I3 * ((cs.mod || {}).I3 ?? 1), OS.secProps(cs).I2 * ((cs.mod || {}).I2 ?? 1)), Em = 550 * 4 * 1000, Ec = cm.E * 1000 * 1;
const lam = Math.pow(Em * 0.15 * Math.sin(2 * th) / (4 * Ec * Ic * hinf), 0.25), aw = 0.175 * Math.pow(lam * H, -0.4) * rinf;
near(s.Linf, Linf, 1e-4, 'Linf'); near(s.hinf, hinf, 1e-4, 'hinf (no beam at the base)'); near(s.lam, lam, 2e-4, 'λ1'); near(s.w, aw, 2e-4, 'strut width a'); near(s.Fc, 4000 * aw * 0.15, 0.05, 'F crushing');
// ---- opening drawn in the panel: αw = Aop/Apanel, reduction 1 − 2αw^0.54 + αw^1.14
{ const o = mk(), M2 = o.M, x0 = 1, x1 = 2, zA = 1, zB = 2.2, ids = [[x0, zA], [x1, zA], [x1, zB], [x0, zB]].map(([x, z]) => OS.getNode(M2, x, 0, z));
  OS.addArea(M2, ids, M2.shellSections[0].name, 'Opening'); M2.areas[M2.areas.length - 1].kind = 'Opening';
  const b = OS.buildAnalysis(OS.clone(M2)), r = b.infills[0], al = (x1 - x0) * (zB - zA) / (o.L * o.H), rf = 1 - 2 * Math.pow(al, 0.54) + Math.pow(al, 1.14);
  near(r.aw, al, 1e-4, 'opening ratio'); near(r.rf, rf, 1e-4, 'reduction factor'); near(r.w, r.a0 * rf, 1e-3, 'reduced width'); }
// ---- section opening ratio when none is drawn; vme caps the strut force (bed-joint sliding) and changes the material peak
{ const b = OS.buildAnalysis(OS.clone(mk({ openRatio: 0.2, vme: 0.2 }).M)), r = b.infills[0];
  near(r.rf, 1 - 2 * Math.pow(0.2, 0.54) + Math.pow(0.2, 1.14), 1e-4, 'section opening ratio');
  near(r.Fs, 200 * r.Linf * 0.15 / Math.cos(r.th * Math.PI / 180), 0.05, 'F sliding'); assert(r.F === Math.min(r.Fc, r.Fs));
  if (r.Fs < r.Fc) { const el = b.elements.find(e => e.tag === r.tag), um = b.uniax.find(u => u.tag === el.mat); near(-um.args[0] * r.w * 0.15, r.F, 0.05, 'Concrete01 peak = strut strength'); } }
// ---- partial height: struts end on the columns at hp·H, columns split there, short-column warning
{ const b = OS.buildAnalysis(OS.clone(mk({ hRatio: 0.6 }).M)), r = b.infills[0], nj = b.nodes.find(n => n[0] === r.j);
  near(nj[3], 0.6 * H, 1e-6, 'strut end height'); assert(b.warnings.some(w => /short column/.test(w)), 'short column warning');
  const cols = b.frames.filter(f => f.kind === 'Column'); assert(cols.length > 2, 'columns split at the strut end'); }
// ---- table
const T = OS.Tables; OS.App = { M, R: null, undo: [], sel: new Set() };
const e = T.list.find(x => x.name === 'Infill equivalent struts (ASCE 41-17)'); assert(e); const t = e.build({ m: M }); assert.strictEqual(t.rows.length, 1); near(t.rows[0][12], s.w, 1e-9, 'table a');
console.log(`infill: a = ${s.w} m (λ1 ${s.lam}), opening / sliding / partial height — OK`);
