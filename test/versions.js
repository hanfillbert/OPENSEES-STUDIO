// E1: model version history — browser storage (capped, change-detected) and the desktop server (files under models/history)
global.window = globalThis;
for (const f of ['model', 'geom', 'matlib', 'hinge', 'analysis']) require('../src/' + f + '.js');
const OS = globalThis.OS, assert = require('assert'), cp = require('child_process'), fs = require('fs'), os = require('os'), path = require('path'); OS.h = () => null; OS.Dlg = {};
if (!OS.hashStr) OS.hashStr = s => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return String(h); };
const store = {}; let quota = 1e9; global.localStorage = { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { const used = Object.values(store).reduce((a, x) => a + x.length, 0) - (store[k] || '').length; if (used + v.length > quota) throw new Error('QuotaExceeded'); store[k] = String(v); }, removeItem: k => { delete store[k]; } };
require('../src/versions.js'); const V = OS.Versions;
(async () => {
  const M = OS.templateModel({ nx: 1, ny: 1, ns: 1 }); let t = 1000; const now = Date.now; Date.now = () => (t += 1000);
  await V.capture(M, 'auto'); assert(await V.capture(M, 'auto') === null, 'unchanged model is not captured again');
  for (let i = 0; i < 15; i++) { M.name = 'm' + i; await V.capture(M, 'auto'); }
  const loc = V.local(); assert.strictEqual(loc.length, V.maxLocal, 'capped'); assert.strictEqual(Object.keys(store).filter(k => k.startsWith('oss_v_')).length, V.maxLocal, 'old contents removed');
  const l = await V.list(); assert.strictEqual(l[0].name, 'm14'); assert.strictEqual(JSON.parse(await V.content(l[0])).name, 'm14');
  // a full storage drops the oldest versions instead of failing
  quota = Object.values(store).filter((x, i, a) => true).reduce((a, x) => a + x.length, 0) - 100; M.name = 'big'; await V.capture(M, 'save'); assert.strictEqual(V.local().slice(-1)[0].name, 'big'); assert(V.local().length < V.maxLocal);
  Date.now = now;
  // desktop server: /api/autosave keeps the last `keep` files, /api/versions lists them, /api/version returns one (no path escape)
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'oss_home_'));
  const srv = cp.spawn('python3', [path.join(__dirname, '../app/studio_app.py'), '--no-gui'], { env: Object.assign({}, process.env, { HOME: home, USERPROFILE: home, OSS_PORT: '0' }) });
  const url = await new Promise((res, rej) => { srv.stdout.on('data', d => { const m = String(d).match(/(http:\/\/127\.0\.0\.1:\d+\/)/); if (m) res(m[1]); }); srv.on('exit', c => rej(new Error('server exit ' + c))); setTimeout(() => rej(new Error('server timeout')), 20000); });
  try {
    const post = (p, b) => fetch(url + p.slice(1), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) });
    for (let i = 0; i < 4; i++) { const r = await post('/api/autosave', { name: 'My model', content: JSON.stringify({ name: 'My model', i }), keep: 3, reason: i ? 'auto' : 'save' }); assert(r.ok); await new Promise(q => setTimeout(q, 1100)); }
    const j = await (await fetch(url + 'api/versions')).json(); assert.strictEqual(j.files.length, 3, 'keep = 3'); assert.strictEqual(j.files[0].model, 'My_model');
    const one = JSON.parse(await (await fetch(url + 'api/version?path=' + encodeURIComponent(j.files[0].path))).text()); assert.strictEqual(one.i, 3, 'newest first');
    assert.strictEqual((await fetch(url + 'api/version?path=' + encodeURIComponent('../../../etc/passwd'))).status, 404, 'no path escape');
    console.log('versions OK — browser', V.local().length, 'kept; server files', j.files.map(f => f.path).join(', '));
  } finally { srv.kill(); }
})().catch(e => { console.error(e); process.exit(1); });
