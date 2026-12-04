// E3: example library — every entry opens (generated, shipped file or text import) and the desktop server serves the files
global.window = globalThis;
for (const f of ['model', 'geom', 'matlib', 'hinge', 'analysis']) require('../src/' + f + '.js');
const OS = globalThis.OS, assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process'); OS.h = () => null; OS.Dlg = {};
for (const f of ['db', 'combogen', 'importer', 'buildwiz', 'bench', 'library']) require('../src/' + f + '.js');
if (!OS.migrate) OS.migrate = o => o;
const NF = globalThis.fetch, LB = OS.Library, dir = path.join(__dirname, '../app/contoh');
(async () => {
  assert(LB.list.every(e => LB.CATS.includes(e.cat) && e.title && e.desc && e.run), 'every entry has a category, description and what to try');
  LB.CATS.forEach(c => assert(LB.list.some(e => e.cat === c), 'category ' + c + ' not empty'));
  LB.list.filter(e => e.file).forEach(e => assert(fs.existsSync(path.join(dir, e.file)), 'shipped: ' + e.file));
  LB.list.filter(e => e.ref).forEach(e => assert(e.ref().length > 5, 'reference text ' + e.title));
  // browser path: fetch contoh/<file>; stubbed with the local folder
  global.fetch = async (u) => { const m = String(u).match(/^contoh\/(.+)$/); if (!m) throw new Error('no server'); const f = path.join(dir, decodeURIComponent(m[1]));
    return fs.existsSync(f) ? { ok: true, text: async () => fs.readFileSync(f, 'utf8') } : { ok: false }; };
  for (const e of LB.list) { const r = await LB.load(e); assert(!r.error, e.title + ': ' + r.error); assert(r.M && r.M.nodes.length > 0 && r.M.frames.length > 0, 'model with members: ' + e.title);
    if (e.imp) assert(Array.isArray(r.report)); }
  global.fetch = async () => { throw new Error('offline'); };
  assert(/contoh/.test((await LB.load(LB.list.find(e => e.file))).error), 'clear message when the file cannot be read');
  // desktop server: /api/examples lists, /api/example serves by name only
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'oss_home_'));
  const srv = cp.spawn('python3', [path.join(__dirname, '../app/studio_app.py'), '--no-gui'], { env: Object.assign({}, process.env, { HOME: home, USERPROFILE: home, OSS_PORT: '0' }) });
  const url = await new Promise((res, rej) => { srv.stdout.on('data', d => { const m = String(d).match(/(http:\/\/127\.0\.0\.1:\d+\/)/); if (m) res(m[1]); }); srv.on('exit', c => rej(new Error('server exit ' + c))); setTimeout(() => rej(new Error('server timeout')), 20000); });
  global.fetch = NF; const F = NF;
  try {
    const j = await (await F(url + 'api/examples')).json(); LB.list.filter(e => e.file).forEach(e => assert(j.files.includes(e.file), 'listed ' + e.file));
    const t = await (await F(url + 'api/example?name=Noh2017_Exp1_FBN_bare.oss.json')).text(); assert(JSON.parse(t).frames.length > 0);
    assert.strictEqual((await F(url + 'api/example?name=' + encodeURIComponent('../studio_app.py'))).status, 404, 'no path escape');
  } finally { srv.kill(); }
  console.log('library: OK —', LB.list.length, 'examples in', LB.CATS.length, 'categories');
})().catch(e => { console.error(e); process.exit(1); });
