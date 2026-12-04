// X4: existing materials — test statistics, ASCE 41-17 Table 10-1 factors, knowledge factor, apply / restore.
global.window = globalThis;
for (const f of ['model', 'geom', 'matlib', 'hinge', 'analysis']) require('../src/' + f + '.js');
const OS = globalThis.OS; OS.h = () => null; OS.Dlg = {};
for (const f of ['tables', 'existing']) require('../src/' + f + '.js');
const assert = require('assert'), near = (a, b, tol, w) => assert(Math.abs(a - b) <= tol, `${w}: ${a} vs ${b}`), X = OS.Exist;
// statistics: 18, 21, 24 → mean 21, sd 3 (n − 1), lower bound 18
const s = X.stats([18, 21, 24]); near(s.mean, 21, 1e-12, 'mean'); near(s.sd, 3, 1e-12, 'sd'); near(s.lb, 18, 1e-12, 'lb'); near(s.cov, 3 / 21, 1e-12, 'cov');
assert.deepStrictEqual(X.parse('18.2, 21.5;19.8  x 0'), [18.2, 21.5, 19.8]);
const M = OS.templateModel({ nx: 1, ny: 1, ns: 1, walls: 'none' }); OS.App = { M, undo: [] };
const con = M.materials.find(m => m.type === 'Concrete'), reb = M.materials.find(m => m.type === 'Rebar');
const fc0 = con.fc, fy0 = reb.fy, fu0 = reb.fu;
M.settings = Object.assign(M.settings || {}, { existing: { level: 'usual', mats: { [con.name]: { mode: 'tests', tests: [18, 21, 24] }, [reb.name]: { mode: 'factor', lb: 240 } } } });
assert.strictEqual(X.kappa(M), 1); M.settings.existing.level = 'minimum'; assert.strictEqual(X.kappa(M), 0.75); M.settings.existing.kappa = 0.9; assert.strictEqual(X.kappa(M), 0.9);
assert(X.warnings(M).some(w => /not applied/.test(w)), 'not applied yet');
const dc = X.derive(M, con), dr = X.derive(M, reb); near(dc.exp, 21, 1e-12, 'concrete expected = mean'); near(dr.exp, 300, 1e-12, 'rebar 240 × 1.25'); near(dr.lb, 240, 1e-12, 'rebar lb');
X.apply(M); assert.strictEqual(con.fc, 21); assert.strictEqual(con.E, Math.round(4700 * Math.sqrt(21))); assert.strictEqual(reb.fy, 300); near(reb.fu, fu0 * 300 / fy0, 0.01, 'fu scaled');
X.apply(M); assert.strictEqual(con.fc, 21, 'apply twice is stable'); assert.strictEqual(con.existOrig.fc, fc0);
const t = OS.Tables.list.find(x => x.name === 'Existing material properties (ASCE 41-17)').build({ m: M }); assert(t.rows.some(r => r[0] === con.name && r[6] === 21 && r[8] === 'yes'), 'table');
// minimum knowledge + nonlinear case → warning in the analysis messages
M.settings.existing.level = 'minimum'; M.cases.push({ name: 'PUSH-X', type: 'Pushover', prev: null, dir: 'X', target: 0.02, steps: 10, pattern: 'Uniform' });
assert(OS.buildAnalysis(OS.clone(M)).warnings.some(w => /Minimum knowledge/.test(w)), 'linear-only warning');
X.restore(M); assert.strictEqual(con.fc, fc0); assert.strictEqual(reb.fy, fy0); assert.strictEqual(reb.fu, fu0); assert(!con.existOrig);
console.log('existing: OK');
