// E2: user manual (chapters, search, HTML export) and guided tutorials (steps that detect a new model or finished results)
global.window = globalThis;
for (const f of ['model', 'geom', 'matlib', 'hinge', 'analysis']) require('../src/' + f + '.js');
const OS = globalThis.OS, assert = require('assert'); OS.h = () => null; OS.Dlg = {};
for (const f of ['db', 'combogen', 'importer', 'buildwiz', 'bench', 'library', 'manual']) require('../src/' + f + '.js');
const MN = OS.Manual, T = OS.Tutorial;
assert(MN.chapters.length >= 10 && new Set(MN.chapters.map(c => c.id)).size === MN.chapters.length, 'unique chapters');
assert.deepStrictEqual(MN.search('').length, MN.chapters.length);
assert(MN.search('kN MPa').some(x => x.c.id === 'units'), 'search finds the units chapter');
assert(MN.search('converge').some(x => x.c.id === 'trouble'));
assert.strictEqual(MN.search('zzqx').length, 0);
const html = MN.html(); assert(/<h2 id="start">/.test(html) && /<h2 id="trouble">/.test(html) && /<\/html>$/.test(html));
// no commercial program names in the manual
assert(!/etabs|sap2000|sap 2000|csi\b/i.test(html), 'neutral wording');
// every menu path quoted in the manual exists in the menus of ui.js
const ui = require('fs').readFileSync(__dirname + '/../src/ui.js', 'utf8');
['New Building Wizard', 'Example Library', 'Version History', 'Check Model', 'Run Analysis', 'Solver Settings', 'Mass Source', 'Load Cases', 'Load Combinations', 'Structural Report', 'Story Drift Check', 'Hinge Results', 'Damage Heatmap per Story', 'Monte Carlo / Parametric Runs', 'Verification Benchmarks', 'User Manual', 'Tutorials']
  .forEach(m => { assert(html.includes(m) || T.lessons.some(L => L.steps.some(s => s.d.includes(m))) || m === 'User Manual' || m === 'Tutorials', 'used: ' + m); assert(ui.includes(m), 'menu has ' + m); });
// tutorials: automatic steps
let panels = 0; T.panel = () => { panels++; }; T.tick = () => {}; global.localStorage = { s: {}, setItem(k, v) { this.s[k] = v; }, getItem(k) { return this.s[k] || null; } };
const App = OS.App = { M: OS.templateModel({ nx: 1, ny: 1, ns: 1 }), R: null };
T.start('first'); assert.strictEqual(T.state.k, 0); assert.strictEqual(T.check(), false, 'same model: wait');
App.M = OS.BuildWiz.build({}).M; assert.strictEqual(T.check(), true); assert.strictEqual(T.state.k, 1, 'new model moves on');
assert.strictEqual(T.check(), false, 'manual step waits for Next'); T.go(4); assert.strictEqual(T.check(), false, 'run step waits for results');
App.R = { cases: { DEAD: { caseType: 'LinearStatic' } } }; assert.strictEqual(T.check(), true); assert.strictEqual(T.state.k, 5);
assert.deepStrictEqual(JSON.parse(localStorage.getItem('oss_tutorial')), { id: 'first', k: 5 }, 'progress kept');
T.start('pushover', 2); App.R = { cases: { G: { caseType: 'NonlinearStatic' } } }; assert.strictEqual(T.check(), false, 'wrong case type');
App.R = { cases: { P: { caseType: 'Pushover' } } }; assert.strictEqual(T.check(), true);
T.go(99); assert.strictEqual(T.state.k, T.state.L.steps.length, 'clamped to the end'); assert.strictEqual(T.check(), false);
T.lessons.forEach(L => L.steps.forEach(s => { assert(s.t && s.d); if (s.act) assert.strictEqual(typeof s.act[1], 'function'); }));
console.log('manual: OK —', MN.chapters.length, 'chapters,', T.lessons.length, 'lessons,', panels, 'panel redraws');
