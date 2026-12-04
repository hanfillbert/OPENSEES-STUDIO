/* OpenSees Studio — E1: model version history. Every few minutes, and on Save, the model is captured when it changed since the
   last capture: in the desktop app as files in <home>/models/history/<model>/ (last 40 kept), in the browser in local storage
   (last 12, oldest dropped when the storage is full). File › Version History lists them to restore or download. */
(function (G) {
  const OS = G.OS, h = OS.h;
  const V = OS.Versions = { every: 5 * 60e3, maxLocal: 12, maxFile: 40, last: null };
  const IDX = 'oss_versions', key = t => 'oss_v_' + t;
  const hash = s => OS.hashStr ? OS.hashStr(s) : String(s.length);
  const count = M => `${(M.nodes || []).length} joints · ${(M.frames || []).length} frames · ${(M.areas || []).length} areas`;
  V.local = () => { try { return JSON.parse(localStorage.getItem(IDX) || '[]'); } catch (e) { return []; } };
  const setLocal = (a) => { try { localStorage.setItem(IDX, JSON.stringify(a)); } catch (e) { /* storage unavailable */ } };
  const server = async (p, body) => { const r = await fetch(p, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}); if (!r.ok) throw new Error(r.status); return r; };
  V.useServer = () => !!(OS.Local && OS.Local.ok);
  // capture the model if it changed; reason: 'auto' | 'save' | 'before restore'
  V.capture = async (M, reason = 'auto') => {
    const s = JSON.stringify(M), hs = hash(s); if (V.last === hs && reason === 'auto') return null; V.last = hs;
    const e = { t: Date.now(), name: M.name || 'model', hash: hs, info: count(M), reason, kb: Math.round(s.length / 1024) };
    if (V.useServer()) { try { await server('/api/autosave', { name: e.name, content: s, keep: V.maxFile, reason }); return e; } catch (err) { /* fall back to the browser */ } }
    let idx = V.local().filter(x => x.hash !== hs); idx.push(e);
    while (idx.length > V.maxLocal) { const o = idx.shift(); try { localStorage.removeItem(key(o.t)); } catch (err) { /* ignore */ } }
    for (;;) { try { localStorage.setItem(key(e.t), s); break; } catch (err) { if (idx.length <= 1) { idx = []; break; } const o = idx.shift(); try { localStorage.removeItem(key(o.t)); } catch (x) { /* ignore */ } } }
    setLocal(idx); return e;
  };
  V.list = async () => {
    const out = V.local().map(e => Object.assign({ where: 'browser' }, e));
    if (V.useServer()) { try { const j = await (await server('/api/versions')).json(); (j.files || []).forEach(f => out.push({ where: 'file', t: f.mtime * 1000, name: f.model, file: f.path, kb: Math.round(f.size / 1024), reason: f.reason || '', info: '' })); } catch (e) { /* older app */ } }
    return out.sort((a, b) => b.t - a.t);
  };
  V.content = async (e) => e.where === 'file' ? (await server('/api/version?path=' + encodeURIComponent(e.file))).text() : localStorage.getItem(key(e.t));
  V.start = (App) => { setInterval(() => { V.capture(App.M, 'auto').catch(() => {}); }, V.every); };
  V.dialog = async () => {
    const App = OS.App, D = OS.Dlg, list = await V.list(), fmt = t => new Date(t).toLocaleString();
    const tb = h('table', { class: 't' }, h('tr', {}, ...['Time', 'Model', 'Size', 'Contents', 'Saved by', 'Stored in', ''].map(x => h('th', {}, x))));
    list.forEach(e => tb.append(h('tr', {}, h('td', {}, fmt(e.t)), h('td', { class: 'l' }, e.name), h('td', {}, e.kb + ' kB'), h('td', { class: 'l' }, e.info || ''), h('td', {}, e.reason || ''), h('td', {}, e.where === 'file' ? 'file' : 'browser'),
      h('td', { style: { whiteSpace: 'nowrap' } }, h('button', { class: 'btn', onclick: async () => { const s = await V.content(e); if (!s) return OS.say('This version is no longer available.');
        await V.capture(App.M, 'before restore'); App.snapshot(); App.replaceModel(OS.migrate(JSON.parse(s))); D.close(); App.toast('Version of ' + fmt(e.t) + ' restored (Undo returns to the previous model)'); } }, 'Restore'),
        h('button', { class: 'btn', onclick: async () => { const s = await V.content(e); if (s) App.download(`${(e.name || 'model').replace(/\W+/g, '_')}_${new Date(e.t).toISOString().slice(0, 16).replace(/[:T]/g, '-')}.oss.json`, s, 'application/json'); } }, 'Download')))));
    D.open('Version History', h('div', {}, list.length ? h('div', { style: { overflowX: 'auto' } }, tb) : h('div', { class: 'note' }, 'No versions yet: the model is captured every 5 minutes when it changed, and on Save.'),
      h('div', { class: 'note' }, V.useServer() ? 'Desktop app: versions are files in the models/history folder (last 40 per model) — they survive closing the app.' : 'Browser: versions are kept in this browser only (last 12; large models may keep fewer). Use File › Save for a permanent copy.')),
      [h('button', { class: 'btn', onclick: async () => { await V.capture(App.M, 'manual'); D.close(); V.dialog(); } }, 'Save a version now'), h('button', { class: 'btn pri', onclick: () => D.close() }, 'Close')], '1000px');
  };
})(typeof window !== 'undefined' ? window : globalThis);
