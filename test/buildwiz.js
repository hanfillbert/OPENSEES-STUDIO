// D9: quick building wizard — grid with unequal spans, column sizes per story group, SNI loads and seismic data
global.window = globalThis;
for (const f of ['model', 'geom', 'matlib', 'hinge', 'analysis']) require('../src/' + f + '.js');
const OS = globalThis.OS, assert = require('assert'); OS.h = () => null; OS.Dlg = {};
for (const f of ['db', 'combogen', 'buildwiz']) require('../src/' + f + '.js');
const r = OS.BuildWiz.build({ xSpans: '6, 8', ySpans: '5', ns: 4, nLow: 2, colLow: '600x600', colUp: '450x450', beam: '350x600', fc: 35, fy: 420, slabT: 130,
  occ: 'Office', sidl: 1.2, facade: 6, roof: 'ya', SS: 0.9, S1: 0.4, cls: 'SD', risk: 'IV', system: 'RC-SMF' }), M = r.M;
assert.deepStrictEqual(M.grids.x.map(g => g.c), [0, 6, 14]); assert.deepStrictEqual(M.grids.y.map(g => g.c), [0, 5]);
assert(M.nodes.some(n => n.x === 14 && n.y === 5), 'far corner at the real coordinates');
const z = id => M.nodes.find(n => n.id === id).z, top = f => Math.max(z(f.i), z(f.j)), story = M.stories;
const cols = M.frames.filter(f => f.kind === 'Column');
assert(cols.filter(f => top(f) <= story[2].elev + 1e-6).every(f => f.sec === 'K600x600'));
assert(cols.filter(f => top(f) > story[2].elev + 1e-6).every(f => f.sec === 'K450x450'));
assert(M.frames.filter(f => f.kind === 'Beam').every(f => f.sec === 'B350x600'));
const K = M.frameSections.find(s => s.name === 'K600x600'); assert.strictEqual(K.mat, 'fc35'); assert.strictEqual(K.b, 600);
assert.strictEqual(M.materials.find(m => m.name === 'fc35').fc, 35); assert(!M.materials.some(m => m.name === 'fc30'), 'unused template concrete removed');
assert.strictEqual(M.shellSections.find(s => s.name === 'Slab130').t, 130);
const live = M.loads.area.filter(l => l.pat === 'Live'), lr = M.loads.area.filter(l => l.pat === 'Lr'), slabs = M.areas.filter(a => a.kind === 'Slab');
assert.strictEqual(live.length + lr.length, slabs.length); assert.strictEqual(lr.length, 2, 'two roof panels'); assert(live.every(l => l.q === 2.4));
assert(M.loads.frame.every(l => l.w === 6));
// SD, SS 0.9 → Fa 1.14; S1 0.4 → Fv 1.9 (SNI 1726 Tables 6/7): SDS = 2/3·1.14·0.9 = 0.684, SD1 = 2/3·1.9·0.4 = 0.5067
assert(Math.abs(r.site.SDS - 0.684) < 2e-3 && Math.abs(r.site.SD1 - 0.5067) < 2e-3, JSON.stringify([r.site.Fa, r.site.Fv]));
assert.strictEqual(M.settings.seismic.Ie, 1.5); assert.strictEqual(M.settings.seismic.R, 8);
const rs = M.cases.find(c => c.type === 'ResponseSpectrum'); assert(Math.abs(rs.scale - 1.5 / 8) < 1e-6);
assert(M.combos.length > 3 && M.combos.some(c => c.items.some(i => i.c === 'LROOF')), 'combos include roof live');
const A = OS.buildAnalysis(OS.clone(M)); assert(A.elements.length > 0);
assert.throws(() => OS.BuildWiz.build({ colLow: 'big' }));
console.log('buildwiz OK —', r.report.slice(0, 2).join(' '));
