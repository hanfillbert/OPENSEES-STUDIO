// Section cut / pier check: 3-storey frame + core walls (elastic shells), lateral joint loads 10 kN in X at every floor joint.
// Expected: cut at Z = 0 (all objects) FX = -(applied total) … i.e. |FX| = total lateral load; cut above storey 1 = load above it;
// sum of pier V at the bottom of storey 1 + column shears = total. Writes test/cuts_val.py.
global.window = globalThis;
require('../src/model.js'); require('../src/geom.js'); require('../src/matlib.js'); require('../src/hinge.js'); require('../src/analysis.js');
const fs = require('fs'); const OS = globalThis.OS; OS.h = OS.h || (() => null); require('../src/groups.js');
OS.RUNNER_PY = fs.readFileSync(__dirname + '/../src/runner.py', 'utf8');
const M = OS.templateModel({ nx: 2, ny: 2, ns: 3, walls: 'core', slab: 'SlabMembrane', name: 'cuts' });
M.loads.nodal = []; let tot = 0, above1 = 0; const z1 = M.stories[1].elev;
M.nodes.filter(n => n.z > 1e-6 && M.stories.some(s => Math.abs(s.elev - n.z) < 1e-6)).forEach(n => { M.loads.nodal.push({ node: n.id, pat: 'EQX', F: [10, 0, 0, 0, 0, 0] }); tot += 10; if (n.z > z1 + 1e-6) above1 += 10; });
M.cases = [{ name: 'LATX', type: 'LinearStatic', loads: [{ pat: 'EQX', sf: 1 }] }, { name: 'DEAD', type: 'LinearStatic', loads: [{ pat: 'Dead', sf: 1 }] }];
M.combos = [{ name: 'C1', type: 'Linear', items: [{ c: 'DEAD', sf: 1.2 }, { c: 'LATX', sf: 1 }] }];
M.groups = [{ name: 'ALL' }];
M.sectionCuts = [{ name: 'BASE', group: 'ALL (all objects)', plane: 'Z', c: 0, side: '+' }, { name: 'ABOVE1', group: 'ALL (all objects)', plane: 'Z', c: z1, side: '+' }];
M.piers = []; let k = 0; const key = a => a.nodes.map(id => OS.nodeById(M, id)).map(p => p.x.toFixed(2) + ',' + p.y.toFixed(2)).sort().slice(0, 1)[0];
const map = new Map(); M.areas.filter(a => a.kind === 'Wall').forEach(a => { const P = a.nodes.map(id => OS.nodeById(M, id)); const xs = P.map(p => p.x), ys = P.map(p => p.y); const kk = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)].map(v => v.toFixed(2)).join(','); if (!map.has(kk)) { map.set(kk, 'P' + (++k)); M.piers.push({ name: 'P' + k }); } a.pier = map.get(kk); });
void key;
const an = OS.buildAnalysis(M);
console.log('cuts', an.cuts.length, an.cuts.slice(0, 3).map(c => `${c.name}|${c.story || ''}|${c.loc || ''} eles=${c.eles.length}`), 'total lateral', tot, 'above storey1', above1);
fs.writeFileSync(`${__dirname}/cuts_val.py`, OS.RUNNER_PY.replace('__MODEL_JSON__', () => JSON.stringify(an)));
fs.writeFileSync(`${__dirname}/cuts_expect.json`, JSON.stringify({ tot, above1 }));
