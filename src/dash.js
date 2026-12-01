/* OpenSees Studio — Response dashboard: the 3D view (with the current contour / damage display), four story profiles
   (displacement, inter-story drift, story shear, overturning moment: minimum, maximum and the current step) and the
   ground-motion (or capacity) history with a moving point. Plays the stored steps and records everything into one video.
   Units: kN, m. Sign convention: values in the chosen global direction (X or Y), + along the axis. */
(function (G) {
  const OS = G.OS, h = OS.h;
  const A = () => OS.App, P = () => OS.Post;
  const DS = OS.Dash = {};
  const W0 = 1920, H0 = 1080;

  // ---------- data: story histories ----------
  function prep(r, dir) {
    const m = r.mon, R = P().R; if (!m || !m.stories) return null;
    const rows = (r.stories || (R.model.stories || []).map(s => ({ name: s.name, z: s.z }))).slice().sort((a, b) => a.z - b.z).filter(s => m.stories[s.name]);
    if (rows.length < 2) return null;
    const k = dir === 'Y' ? { u: 'uy', d: 'dy', v: 'vy' } : { u: 'ux', d: 'dx', v: 'vx' };
    const n = m.stories[rows[0].name][k.u].length;
    const ser = (key) => rows.map(s => m.stories[s.name][key]);
    const U = ser(k.u), D = ser(k.d), V = ser(k.v);
    // overturning moment at each level = Σ (story shear × story height) of the stories above (kNm)
    const O = rows.map(() => new Array(n).fill(0));
    for (let t = 0; t < n; t++) { let acc = 0; for (let i = rows.length - 1; i >= 1; i--) { acc += (V[i][t] || 0) * (rows[i].z - rows[i - 1].z); O[i - 1][t] = acc; } }
    const env = (S) => ({ min: S.map(a => Math.min(...a)), max: S.map(a => Math.max(...a)) });
    return { rows, n, U, D, V, O, eU: env(U), eD: env(D), eV: env(V), eO: env(O) };
  }

  // ---------- drawing helpers ----------
  function frame(g, x, y, w, hh, title) {
    g.fillStyle = '#fff'; g.fillRect(x, y, w, hh); g.strokeStyle = '#b9c2cf'; g.lineWidth = 1; g.strokeRect(x + 0.5, y + 0.5, w - 1, hh - 1);
    g.fillStyle = '#1d2530'; g.font = 'bold 15px Segoe UI, Arial, sans-serif'; g.textAlign = 'center'; g.fillText(title, x + w / 2, y + hh - 8);
  }
  function axes(g, x, y, w, hh, lo, hi) {
    const L = x + 46, R = x + w - 10, T = y + 10, B = y + hh - 46; if (hi - lo < 1e-12) { hi = lo + 1; }
    const X = v => L + (v - lo) / (hi - lo) * (R - L);
    g.font = '11px Segoe UI, Arial, sans-serif'; g.fillStyle = '#5d6b7c'; g.strokeStyle = '#e6eaf0'; g.textAlign = 'center';
    for (let k = 0; k <= 4; k++) { const v = lo + (hi - lo) * k / 4, xx = X(v); g.beginPath(); g.moveTo(xx, T); g.lineTo(xx, B); g.stroke(); g.fillText(OS.fmt(v), xx, B + 14); }
    if (lo < 0 && hi > 0) { g.strokeStyle = '#1d2530'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(X(0), T); g.lineTo(X(0), B); g.stroke(); g.lineWidth = 1; }
    return { L, R, T, B, X };
  }
  // profile: vals per level (line through levels) or per story (steps over the story height)
  function profile(g, box, d, which, title, t, tw) {
    const st = which === 'D' || which === 'V', S = d[which], E = d['e' + which];
    let lo = Math.min(0, ...E.min), hi = Math.max(0, ...E.max); const pad = (hi - lo) * 0.06 || 1; lo -= pad; hi += pad;
    frame(g, box.x, box.y, box.w, box.h, title);
    const ax = axes(g, box.x, box.y, box.w, box.h, lo, hi), z0 = d.rows[0].z, z1 = d.rows[d.rows.length - 1].z;
    const Y = z => ax.B - (z - z0) / ((z1 - z0) || 1) * (ax.B - ax.T);
    g.font = '10px Segoe UI, Arial, sans-serif'; g.fillStyle = '#7a8796'; g.textAlign = 'left'; d.rows.forEach(r => { g.fillText(r.name, ax.R - 34, Y(r.z) - 2); });
    const cur = d.rows.map((_, i) => { const a = S[i]; const k = Math.min(a.length - 1, t), k2 = Math.min(a.length - 1, t + 1); return a[k] + (a[k2] - a[k]) * tw; });
    const draw = (vals, col, lw) => {
      g.strokeStyle = col; g.lineWidth = lw; g.beginPath();
      if (st) { for (let i = 1; i < d.rows.length; i++) { const xx = ax.X(vals[i]); if (i === 1) g.moveTo(xx, Y(d.rows[0].z)); else g.lineTo(xx, Y(d.rows[i - 1].z)); g.lineTo(xx, Y(d.rows[i].z)); } }
      else d.rows.forEach((r, i) => { const xx = ax.X(vals[i]), yy = Y(r.z); i ? g.lineTo(xx, yy) : g.moveTo(xx, yy); });
      g.stroke();
    };
    draw(E.min, '#2b8a3e', 1.6); draw(E.max, '#c92a2a', 1.6); draw(cur, '#3b5bdb', 2.4);
  }
  function legend(g, x, y, stepTxt) {
    g.fillStyle = 'rgba(255,255,255,0.95)'; g.fillRect(x, y, 150, 66); g.strokeStyle = '#b9c2cf'; g.strokeRect(x + 0.5, y + 0.5, 150, 66);
    g.font = 'bold 12px Segoe UI, Arial, sans-serif'; g.fillStyle = '#1d2530'; g.textAlign = 'left'; g.fillText('Legend', x + 8, y + 15);
    [['#2b8a3e', 'Minimum'], ['#c92a2a', 'Maximum'], ['#3b5bdb', stepTxt]].forEach(([c, t], i) => { g.strokeStyle = c; g.lineWidth = 2.4; g.beginPath(); g.moveTo(x + 10, y + 28 + i * 14); g.lineTo(x + 34, y + 28 + i * 14); g.stroke(); g.fillStyle = '#1d2530'; g.font = '11px Segoe UI, Arial, sans-serif'; g.fillText(t, x + 40, y + 32 + i * 14); });
  }
  // history strip: ground acceleration (time history) or capacity curve (pushover) with the moving point
  function history(g, box, r, kf) {
    let xs, ys, xl, yl, title;
    if (r.hist && r.hist.ag && r.hist.time) { xs = r.hist.time; ys = r.hist.ag; xl = 'Time (s)'; yl = 'Accel (g)'; title = 'Ground Acceleration'; }
    else if (r.curve) { xs = r.curve.disp; ys = r.curve.shear; xl = 'Roof displacement (m)'; yl = 'Base shear (kN)'; title = 'Capacity curve'; }
    else if (r.mon) { xs = r.mon.x; ys = r.mon.V.map(v => v[0]); xl = r.mon.xname; yl = 'Base shear X (kN)'; title = 'Base shear'; }
    if (!xs) return;
    g.fillStyle = '#fff'; g.fillRect(box.x, box.y, box.w, box.h);
    const L = box.x + 70, R = box.x + box.w - 20, T = box.y + 34, B = box.y + box.h - 30;
    let x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(0, ...ys), y1 = Math.max(0, ...ys); if (x1 - x0 < 1e-12) x1 = x0 + 1; const py = (y1 - y0) * 0.08 || 1; y0 -= py; y1 += py;
    const X = v => L + (v - x0) / (x1 - x0) * (R - L), Y = v => B - (v - y0) / (y1 - y0) * (B - T);
    g.strokeStyle = '#e6eaf0'; g.lineWidth = 1; g.font = '11px Segoe UI, Arial, sans-serif'; g.fillStyle = '#5d6b7c';
    for (let k = 0; k <= 8; k++) { const v = x0 + (x1 - x0) * k / 8, xx = X(v); g.beginPath(); g.moveTo(xx, T); g.lineTo(xx, B); g.stroke(); g.textAlign = 'center'; g.fillText(OS.fmt(v), xx, B + 14); }
    for (let k = 0; k <= 4; k++) { const v = y0 + (y1 - y0) * k / 4, yy = Y(v); g.beginPath(); g.moveTo(L, yy); g.lineTo(R, yy); g.stroke(); g.textAlign = 'right'; g.fillText(OS.fmt(v), L - 6, yy + 4); }
    g.strokeStyle = '#1d2530'; g.beginPath(); g.moveTo(L, Y(0)); g.lineTo(R, Y(0)); g.stroke();
    g.strokeStyle = '#c2255c'; g.lineWidth = 1.3; g.beginPath(); xs.forEach((v, i) => { const xx = X(v), yy = Y(ys[i]); i ? g.lineTo(xx, yy) : g.moveTo(xx, yy); }); g.stroke();
    const i0 = Math.min(xs.length - 1, Math.floor(kf)), i1 = Math.min(xs.length - 1, i0 + 1), t = kf - Math.floor(kf), px = X(xs[i0] + (xs[i1] - xs[i0]) * t), pyy = Y(ys[i0] + (ys[i1] - ys[i0]) * t);
    g.fillStyle = '#e00'; g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.beginPath(); g.arc(px, pyy, 7, 0, 7); g.fill(); g.stroke();
    g.fillStyle = '#1d2530'; g.font = 'bold 22px Segoe UI, Arial, sans-serif'; g.textAlign = 'center'; g.fillText(title, (L + R) / 2, box.y + 24);
    g.font = '12px Segoe UI, Arial, sans-serif'; g.fillText(xl, (L + R) / 2, box.y + box.h - 4); g.save(); g.translate(box.x + 16, (T + B) / 2); g.rotate(-Math.PI / 2); g.fillText(yl, 0, 0); g.restore();
  }

  // ---------- compose one frame ----------
  DS.compose = (cv, o) => {
    const g = cv.getContext('2d'), Pp = P(), r = Pp.cur(), st = Pp.st; if (!r) return;
    g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#ffffff'; g.fillRect(0, 0, W0, H0);
    // title
    { let fs = 38; g.font = `bold ${fs}px Segoe UI, Arial, sans-serif`; while (fs > 18 && g.measureText(o.title).width > 1130) { fs -= 2; g.font = `bold ${fs}px Segoe UI, Arial, sans-serif`; } g.fillStyle = '#16233a'; g.textAlign = 'left'; g.fillText(o.title, 26, 52); }
    // 3D view (current viewport image: contour / damage / hinges as set in the post-processor)
    const vc = (DS.view && DS.view.cv) || A().viewer.cv, bx = { x: 10, y: 70, w: 1150, h: 740 };
    if (vc && vc.width) { const s = Math.min(bx.w / vc.width, bx.h / vc.height), w = vc.width * s, hh = vc.height * s; g.drawImage(vc, bx.x + (bx.w - w) / 2, bx.y + (bx.h - hh) / 2, w, hh); }
    if (o.caption) { g.fillStyle = '#16233a'; g.font = 'bold 30px Segoe UI, Arial, sans-serif'; g.textAlign = 'left'; o.caption.split('\n').forEach((l, i) => g.fillText(l, 30, 740 + i * 36)); }
    // step index
    const sn = r.snaps && st.step >= 0 ? r.snaps[st.step] : null, s1 = sn && r.snaps[st.step + 1];
    const kf = sn ? sn.step + (st.tw && s1 ? (s1.step - sn.step) * st.tw : 0) : (r.mon ? r.mon.x.length - 1 : 0);
    // profiles
    const d = prep(r, o.dir);
    if (d) {
      const t = Math.min(d.n - 1, Math.floor(kf)), tw = kf - Math.floor(kf), X0 = 1170, Y0 = 10, w = 370, hh = 395;
      profile(g, { x: X0, y: Y0, w, h: hh }, d, 'U', 'Displacement (m)', t, tw);
      profile(g, { x: X0 + w + 4, y: Y0, w, h: hh }, d, 'D', 'Inter-story drift (m/m)', t, tw);
      profile(g, { x: X0, y: Y0 + hh + 6, w, h: hh }, d, 'V', 'Story shear (kN)', t, tw);
      profile(g, { x: X0 + w + 4, y: Y0 + hh + 6, w, h: hh }, d, 'O', 'Overturning moment (kNm)', t, tw);
      const tt = r.mon && r.mon.x[Math.min(r.mon.x.length - 1, Math.round(kf))];
      legend(g, X0 + 2 * w + 4 - 160, Y0 + hh + 16, sn ? `Step ${Math.round(kf)}${tt != null ? ' · ' + OS.fmt(tt) + (r.caseType === 'TimeHistory' ? ' s' : '') : ''}` : 'Final');
    } else { g.fillStyle = '#5d6b7c'; g.font = '16px Segoe UI, Arial, sans-serif'; g.fillText('Story profiles need a nonlinear static / pushover / time-history case.', 1190, 400); }
    // history strip
    history(g, { x: 10, y: 820, w: 1500, h: 250 }, r, kf);
    // credits / logos
    g.fillStyle = '#5d6b7c'; g.font = '12px Segoe UI, Arial, sans-serif'; g.textAlign = 'left';
    g.fillText('OpenSees Studio ' + (OS.APP_VERSION || ''), 1530, 1040); g.fillText(`${r.caseType || ''} · ${st.key} · direction ${o.dir}`, 1530, 1058);
    if (DS.logo && DS.logo.complete) g.drawImage(DS.logo, 1530, 850, 360, 120);
  };

  // ---------- window with playback and recording ----------
  DS.open = () => {
    const Pp = P(); if (!Pp || !Pp.R) return OS.say('Run an analysis first (or import results).');
    const r = Pp.cur(); if (!r || !r.snaps || r.snaps.length < 2) return OS.say('Choose a nonlinear static, pushover or time-history case with stored steps (Analysis Options › Stored steps).');
    if (!DS.logo && OS.LOGOS) { DS.logo = new Image(); DS.logo.src = 'data:image/png;base64,' + OS.LOGOS; }
    const o = { title: 'Nonlinear Response History Analysis — ' + (A().M.name || ''), caption: '', dir: r.dir === 'Y' ? 'Y' : 'X', dur: 20, fps: 30 };
    if (r.caseType !== 'TimeHistory') o.title = (r.caseType === 'Pushover' ? 'Pushover Analysis — ' : 'Nonlinear Analysis — ') + (A().M.name || '');
    const q = Pp.st.q && Pp.st.mode === 'contour' ? Pp.st.q : null; if (q && /CrR/.test(q)) o.caption = 'Tensile cracking\nof RC members'; else if (q && /YR/.test(q)) o.caption = 'Rebar yielding';
    // a dedicated 3D view at the dashboard size (sharp, same camera direction and display settings as the main view)
    const host = h('div', { style: { position: 'fixed', left: '-12000px', top: '0', width: '1150px', height: '740px' } }, h('canvas')); document.body.append(host);
    const mv = A().viewer, v = DS.view = new OS.Viewer(host.firstChild, A()); v.dash = true; v.cam.yaw = mv.cam.yaw; v.cam.pitch = mv.cam.pitch; v.opts = Object.assign({}, mv.opts);
    if (mv.overlay) v.overlay = Object.assign(Object.create(mv.overlay), { pick: () => null }); v.resize(); v.fit(); v.dirty = false;
    const cleanup = () => { v.dead = true; host.remove(); DS.view = null; };
    const cv = h('canvas', { width: W0, height: H0, style: { width: '100%', height: 'auto', display: 'block', background: '#fff', border: '1px solid #b9c2cf' } });
    const n = r.snaps.length, st = Pp.st; let playing = false, raf = 0;
    const sl = h('input', { type: 'range', min: 0, max: (n - 1) * 100, value: st.step < 0 ? (n - 1) * 100 : st.step * 100, style: { flex: 1 }, oninput: () => { stop(); setP(+sl.value / 100); } });
    const setP = async (p) => { st.step = Math.min(n - 1, Math.floor(p)); st.tw = Math.min(1, p - st.step); Pp.cache = {}; Pp.refresh(); try { v.draw(); } catch (e) { /* first frame */ } await nf(); DS.compose(cv, o); };
    const nf = () => new Promise(res => requestAnimationFrame(() => requestAnimationFrame(res)));
    const stop = () => { playing = false; cancelAnimationFrame(raf); playB.textContent = '▶ Play'; };
    const play = () => { if (playing) return stop(); playing = true; playB.textContent = '❚❚ Pause'; const t0 = performance.now(), p0 = +sl.value / 100 >= n - 1 ? 0 : +sl.value / 100;
      const tick = async (now) => { if (!playing) return; const p = p0 + (now - t0) / (o.dur * 1000) * (n - 1); if (p >= n - 1) { sl.value = (n - 1) * 100; await setP(n - 1); return stop(); } sl.value = p * 100; await setP(p); raf = requestAnimationFrame(tick); };
      raf = requestAnimationFrame(tick); };
    const playB = h('button', { class: 'btn pri', onclick: play }, '▶ Play');
    const record = async () => {
      stop(); if (!cv.captureStream || !G.MediaRecorder) return OS.say('Video recording is not supported here.');
      const stream = cv.captureStream(0), track = stream.getVideoTracks()[0], mime = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find(m => MediaRecorder.isTypeSupported(m));
      const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 12e6 }), chunks = []; rec.ondataavailable = e => e.data.size && chunks.push(e.data); rec.start();
      recB.disabled = true; const frames = Math.max(2, Math.round(o.dur * o.fps));
      for (let f = 0; f <= frames; f++) { sl.value = f / frames * (n - 1) * 100; await setP(f / frames * (n - 1)); track.requestFrame && track.requestFrame(); recB.textContent = `Recording ${Math.round(f / frames * 100)} %`; await new Promise(res => setTimeout(res, 1000 / o.fps)); }
      for (let f = 0; f < o.fps; f++) { track.requestFrame && track.requestFrame(); await new Promise(res => setTimeout(res, 1000 / o.fps)); }
      await new Promise(res => { rec.onstop = res; rec.stop(); }); recB.disabled = false; recB.textContent = '● Record video';
      const blob = new Blob(chunks, { type: 'video/webm' }); A().download((A().M.name || 'dashboard').replace(/\W+/g, '_') + '_' + st.key + '_dashboard.webm', blob, 'video/webm');
    };
    const recB = h('button', { class: 'btn', onclick: record }, '● Record video');
    const png = h('button', { class: 'btn', onclick: () => cv.toBlob(b => A().download((A().M.name || 'dashboard').replace(/\W+/g, '_') + '_dashboard.png', b, 'image/png')) }, 'PNG');
    const frm = OS.Dlg.form(o, [['title', 'Title', 'text'], ['caption', 'Caption (under the 3D view)', 'text'], ['dir', 'Direction', 'select', ['X', 'Y']], ['dur', 'Duration (play / video)', 'num', 's'], ['fps', 'Video frame rate', 'select', [30, 60]]], () => { o.dur = +o.dur || 20; o.fps = +o.fps || 30; DS.compose(cv, o); });
    OS.Dlg.open('Response Dashboard — ' + st.key, h('div', {}, cv, h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center', margin: '8px 0' } }, playB, sl, recB, png),
      h('details', {}, h('summary', { class: 'small' }, 'Settings'), frm, h('div', { class: 'btns' }, h('button', { class: 'btn', onclick: () => { v.cam.yaw = mv.cam.yaw; v.cam.pitch = mv.cam.pitch; v.fit(); setP(+sl.value / 100); } }, 'Use the camera of the main view'))),
      h('div', { class: 'small muted' }, 'The 3D part shows the main view as it is set in Post-processing (scalar contour, damage levels, hinges, deformation scale, camera). Profiles: green = minimum, red = maximum over the whole analysis, blue = current step. Overturning moment = Σ story shear × story height above the level.')),
      [h('button', { class: 'btn', onclick: () => { stop(); cleanup(); OS.Dlg.close(); } }, 'Close')], 'min(1300px,97vw)');
    OS.Dlg._onClose = () => { stop(); cleanup(); };
    setP(st.step < 0 ? n - 1 : st.step + (st.tw || 0));
  };
})(typeof window !== 'undefined' ? window : globalThis);
