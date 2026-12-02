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
  function profile(g, box, d, which, title, t, tw, o) {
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
    if (o.showMin) draw(E.min, o.colMin, 1.6); if (o.showMax) draw(E.max, o.colMax, 1.6); draw(cur, o.colCur, 2.4);
  }
  function legend(g, x, y, stepTxt, o) {
    g.fillStyle = 'rgba(255,255,255,0.95)'; g.fillRect(x, y, 150, 66); g.strokeStyle = '#b9c2cf'; g.strokeRect(x + 0.5, y + 0.5, 150, 66);
    g.font = 'bold 12px Segoe UI, Arial, sans-serif'; g.fillStyle = '#1d2530'; g.textAlign = 'left'; g.fillText('Legend', x + 8, y + 15);
    [[o.colMin, 'Minimum', o.showMin], [o.colMax, 'Maximum', o.showMax], [o.colCur, stepTxt, true]].filter(x => x[2]).forEach(([c, t], i) => { g.strokeStyle = c; g.lineWidth = 2.4; g.beginPath(); g.moveTo(x + 10, y + 28 + i * 14); g.lineTo(x + 34, y + 28 + i * 14); g.stroke(); g.fillStyle = '#1d2530'; g.font = '11px Segoe UI, Arial, sans-serif'; g.fillText(t, x + 40, y + 32 + i * 14); });
  }
  // ---------- panels available for the dashboard ----------
  const PROF = { U: 'Displacement (m)', D: 'Inter-story drift (m/m)', V: 'Story shear (kN)', O: 'Overturning moment (kNm)' };
  DS.choices = (r) => {
    const out = [['none', '— none —']];
    Object.entries(PROF).forEach(([k, l]) => out.push(['prof:' + k, 'Story profile: ' + l]));
    const cat = P().seriesCat(r), xn = r.mon ? r.mon.xname : 'x';
    cat.filter(([id]) => id !== 'step' && id !== 'x').forEach(([id, l]) => out.push(['xy:x:' + id, `${l} vs ${xn}`]));
    const has = id => cat.some(c => c[0] === id);
    if (has('roofUx') && has('VX')) out.push(['xy:roofUx:VX', 'Hysteresis: roof displacement X vs base shear X']);
    if (has('roofUy') && has('VY')) out.push(['xy:roofUy:VY', 'Hysteresis: roof displacement Y vs base shear Y']);
    if (has('roofRx') && has('VWx')) out.push(['xy:roofRx:VWx', 'Capacity: roof drift X vs V/W']);
    if (r.conv) out.push(['conv:it', 'Convergence: iterations per step'], ['conv:norm', 'Convergence: residual norm per step']);
    return out;
  };
  // generic step-indexed curve: the whole curve stays, only the point moves
  function xyPanel(g, box, r, kf, id, o, big) {
    const [, xid, yid] = id.split(':'), cat = Object.fromEntries(P().seriesCat(r).map(([k, l, f]) => [k, [l, f]]));
    if (!cat[xid] || !cat[yid]) return false;
    const xs = cat[xid][1](), ys = cat[yid][1](), xl = cat[xid][0], yl = cat[yid][0];
    g.fillStyle = '#fff'; g.fillRect(box.x, box.y, box.w, box.h); g.strokeStyle = '#b9c2cf'; g.lineWidth = 1; g.strokeRect(box.x + 0.5, box.y + 0.5, box.w - 1, box.h - 1);
    const L = box.x + (big ? 70 : 56), R = box.x + box.w - 14, T = box.y + (big ? 36 : 12), B = box.y + box.h - (big ? 32 : 48);
    let x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(0, ...ys), y1 = Math.max(0, ...ys); if (x1 - x0 < 1e-12) x1 = x0 + 1; const py = (y1 - y0) * 0.08 || 1; y0 -= py; y1 += py;
    const X = v => L + (v - x0) / (x1 - x0) * (R - L), Y = v => B - (v - y0) / (y1 - y0) * (B - T);
    g.strokeStyle = '#e6eaf0'; g.font = '11px Segoe UI, Arial, sans-serif'; g.fillStyle = '#5d6b7c';
    const nx = big ? 8 : 4; for (let k = 0; k <= nx; k++) { const v = x0 + (x1 - x0) * k / nx, xx = X(v); g.beginPath(); g.moveTo(xx, T); g.lineTo(xx, B); g.stroke(); g.textAlign = 'center'; g.fillText(OS.fmt(v), xx, B + 14); }
    for (let k = 0; k <= 4; k++) { const v = y0 + (y1 - y0) * k / 4, yy = Y(v); g.beginPath(); g.moveTo(L, yy); g.lineTo(R, yy); g.stroke(); g.textAlign = 'right'; g.fillText(OS.fmt(v), L - 5, yy + 4); }
    g.strokeStyle = '#1d2530'; g.beginPath(); g.moveTo(L, Y(0)); g.lineTo(R, Y(0)); g.stroke();
    g.strokeStyle = o.colCurve; g.lineWidth = 1.4; g.beginPath(); xs.forEach((v, k) => { const xx = X(v), yy = Y(ys[k]); k ? g.lineTo(xx, yy) : g.moveTo(xx, yy); }); g.stroke();
    const i0 = Math.min(xs.length - 1, Math.floor(kf)), i1 = Math.min(xs.length - 1, i0 + 1), t = kf - Math.floor(kf);
    g.fillStyle = o.colPoint; g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.beginPath(); g.arc(X(xs[i0] + (xs[i1] - xs[i0]) * t), Y(ys[i0] + (ys[i1] - ys[i0]) * t), big ? 7 : 5.5, 0, 7); g.fill(); g.stroke();
    g.fillStyle = '#1d2530'; g.textAlign = 'center';
    if (big) { g.font = 'bold 22px Segoe UI, Arial, sans-serif'; g.fillText(o.bottomTitle || yl, (L + R) / 2, box.y + 25); g.font = '12px Segoe UI, Arial, sans-serif'; g.fillText(xl, (L + R) / 2, box.y + box.h - 4); }
    else { g.font = 'bold 14px Segoe UI, Arial, sans-serif'; g.fillText(`${yl} vs ${xl}`.slice(0, 64), box.x + box.w / 2, box.y + box.h - 8); }
    return true;
  }
  function panel(g, box, r, d, kf, id, o, isLast, stepTxt) {
    if (!id || id === 'none') return;
    if (id.startsWith('prof:')) {
      if (!d) return; const w = id.slice(5), t = Math.min(d.n - 1, Math.floor(kf)), tw = kf - Math.floor(kf);
      profile(g, box, d, w, PROF[w], t, tw, o);
      if (isLast) legend(g, box.x + box.w - 160, box.y + 10, stepTxt, o);
    } else if (id.startsWith('xy:')) xyPanel(g, box, r, kf, id, o, false);
    else if (id.startsWith('conv:') && r.conv) { // dots per step: green Newton, orange other algorithm / substeps, red not converged; ring = current step
      const cv = r.conv, q = id.slice(5), v = cv.it.map((x, i) => q === 'norm' ? (cv.norm[i] > 0 ? Math.log10(cv.norm[i]) : 0) : x), n = v.length;
      g.fillStyle = '#fff'; g.fillRect(box.x, box.y, box.w, box.h); g.strokeStyle = '#b9c2cf'; g.strokeRect(box.x + 0.5, box.y + 0.5, box.w - 1, box.h - 1);
      const L = box.x + 50, R = box.x + box.w - 12, T = box.y + 12, B = box.y + box.h - 46; let lo = Math.min(0, ...v), hi = Math.max(1, ...v); if (hi - lo < 1e-9) hi = lo + 1;
      const X = i => L + i / Math.max(1, n - 1) * (R - L), Y = y => B - (y - lo) / (hi - lo) * (B - T);
      g.font = '11px Segoe UI, Arial, sans-serif'; g.fillStyle = '#5d6b7c'; g.strokeStyle = '#e6eaf0'; g.textAlign = 'right';
      for (let k = 0; k <= 4; k++) { const y = lo + (hi - lo) * k / 4; g.beginPath(); g.moveTo(L, Y(y)); g.lineTo(R, Y(y)); g.stroke(); g.fillText(OS.fmt(y), L - 4, Y(y) + 4); }
      v.forEach((y, i) => { g.fillStyle = cv.how[i] < 0 ? '#c92a2a' : cv.how[i] > 0 ? '#e67700' : '#2b8a3e'; g.fillRect(X(i) - 1.5, Y(y) - 1.5, 3, 3); });
      const k = Math.min(n - 1, Math.max(0, Math.round(kf) - 1)); g.strokeStyle = o.colPoint; g.lineWidth = 2; g.beginPath(); g.arc(X(k), Y(v[k]), 6, 0, 7); g.stroke(); g.lineWidth = 1;
      g.fillStyle = '#1d2530'; g.font = 'bold 14px Segoe UI, Arial, sans-serif'; g.textAlign = 'center'; g.fillText(q === 'norm' ? 'Convergence: log10 residual norm per step' : 'Convergence: iterations per step', box.x + box.w / 2, box.y + box.h - 8);
    }
  }

  // ---------- page formats (landscape for presentations; portrait / square for Instagram & TikTok) ----------
  DS.FMT = { land: [1920, 1080, 'Landscape 16:9 (1920×1080) — YouTube / slides'], story: [1080, 1920, 'Story / Reels / TikTok 9:16 (1080×1920)'],
    feed: [1080, 1350, 'Instagram feed 4:5 (1080×1350)'], square: [1080, 1080, 'Square 1:1 (1080×1080)'] };
  // rectangles of every block for the chosen format
  DS.layout = (o) => {
    const [W, H] = DS.FMT[o.fmt] || DS.FMT.land, panels = (o.panels || []).filter(p => p && p !== 'none'), hasB = o.bottom && o.bottom !== 'none', L = { W, H, panels };
    if (!DS.FMT[o.fmt] || o.fmt === 'land') {
      const footH = hasB ? 260 : (o.showLogos ? 150 : 0), top = 70, mainH = H - top - footH - 10, w3 = o.show3D ? (panels.length ? Math.round(W * (+o.split || 0.6)) : W - 10) : 0;
      L.title = { x: 26, y: 50, w: o.show3D && panels.length ? w3 - 40 : W - 60, size: 38 };
      L.view = o.show3D ? { x: 10, y: top, w: w3 - 10, h: mainH } : null;
      L.grid = panels.length ? { x: w3 + 6, y: 10, w: W - w3 - 16, h: mainH + 60 } : null;
      const logoW = o.showLogos ? 410 : 0;
      L.bottom = hasB ? { x: 10, y: H - footH, w: W - 20 - logoW, h: footH - 10 } : null;
      L.logos = o.showLogos ? { x: W - logoW + 20, y: H - footH + 20, w: 360, h: 120, text: true } : null;
      return L;
    }
    // portrait / square: title, 3D view, panel grid, bottom strip, logos — stacked; story keeps the top / bottom UI zones free
    const safeT = o.fmt === 'story' ? 210 : 40, safeB = o.fmt === 'story' ? 230 : 30, pad = 28;
    L.title = { x: pad, y: safeT + 44, w: W - 2 * pad, size: o.fmt === 'square' ? 40 : 46, wrap: true };
    let y = safeT + (o.fmt === 'square' ? 70 : 120);
    const logoH = o.showLogos ? (o.fmt === 'square' ? 70 : 96) : 0, bH = hasB ? (o.fmt === 'story' ? 300 : o.fmt === 'feed' ? 230 : 190) : 0;
    const avail = H - y - safeB - logoH - bH - 12, nG = panels.length, cols = Math.max(1, Math.min(+o.cols || 2, nG || 1)), rows = Math.ceil(nG / cols);
    const gH = nG ? Math.min(avail * (o.show3D ? (o.fmt === 'square' ? 0.42 : 0.46) : 1), rows * 380) : 0, vH = o.show3D ? avail - gH - (nG ? 8 : 0) : 0;
    L.view = o.show3D ? { x: pad / 2, y, w: W - pad, h: vH } : null; y += vH + (nG && o.show3D ? 8 : 0);
    L.grid = nG ? { x: pad / 2, y, w: W - pad, h: gH } : null; y += gH + (nG ? 8 : 0);
    L.bottom = hasB ? { x: pad / 2, y, w: W - pad, h: bH } : null; y += bH + 4;
    L.logos = o.showLogos ? { x: W - pad - logoH * 3, y, w: logoH * 3, h: logoH, text: false } : null;
    return L;
  };

  // ---------- compose one frame ----------
  DS.compose = (cv, o) => {
    const g = cv.getContext('2d'), Pp = P(), r = Pp.cur(), st = Pp.st; if (!r) return;
    const L = DS.layout(o), W0 = L.W, H0 = L.H; if (cv.width !== W0 || cv.height !== H0) { cv.width = W0; cv.height = H0; }
    g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = o.bg || '#ffffff'; g.fillRect(0, 0, W0, H0);
    { // title (portrait: up to two lines)
      const T = L.title; let fs = T.size; const set = () => { g.font = `bold ${fs}px Segoe UI, Arial, sans-serif`; }; set(); g.fillStyle = o.colTitle || '#16233a'; g.textAlign = 'left';
      if (T.wrap && g.measureText(o.title).width > T.w) {
        const words = String(o.title).split(' '); let l1 = ''; for (const w of words) { if (g.measureText((l1 + ' ' + w).trim()).width > T.w) break; l1 = (l1 + ' ' + w).trim(); }
        let l2 = String(o.title).slice(l1.length).trim(); while (fs > 22 && g.measureText(l2).width > T.w) { fs -= 2; set(); }
        g.fillText(l1, T.x, T.y); g.fillText(l2, T.x, T.y + fs * 1.2);
      } else { while (fs > 16 && g.measureText(o.title).width > T.w) { fs -= 2; set(); } g.fillText(o.title, T.x, T.y); }
    }
    if (L.view) {
      const vc = (DS.view && DS.view.cv) || A().viewer.cv, bx = L.view;
      if (vc && vc.width) { const s = Math.min(bx.w / vc.width, bx.h / vc.height), w = vc.width * s, hh = vc.height * s; g.drawImage(vc, bx.x + (bx.w - w) / 2, bx.y + (bx.h - hh) / 2, w, hh); }
      if (o.caption) { const fs = o.fmt && o.fmt !== 'land' ? 34 : 30; g.fillStyle = o.colTitle || '#16233a'; g.font = `bold ${fs}px Segoe UI, Arial, sans-serif`; g.textAlign = 'left'; const ls = String(o.caption).split(/\\n|\n|\|/); ls.forEach((l, i) => g.fillText(l.trim(), bx.x + 20, bx.y + bx.h - 20 - (ls.length - 1 - i) * (fs + 6))); }
    }
    const sn = r.snaps && st.step >= 0 ? r.snaps[st.step] : null, s1 = sn && r.snaps[st.step + 1];
    const kf = sn ? sn.step + (st.tw && s1 ? (s1.step - sn.step) * st.tw : 0) : (r.mon ? r.mon.x.length - 1 : 0);
    const tt = r.mon && r.mon.x[Math.min(r.mon.x.length - 1, Math.round(kf))], stepTxt = sn ? `Step ${Math.round(kf)}${tt != null ? ' · ' + OS.fmt(tt) + (r.caseType === 'TimeHistory' ? ' s' : '') : ''}` : 'Final';
    if (L.grid) {
      const panels = L.panels, d = prep(r, o.dir), G_ = L.grid, cols = Math.max(1, Math.min(+o.cols || 2, panels.length)), rows = Math.ceil(panels.length / cols);
      const pw = (G_.w - (cols - 1) * 6) / cols, ph = (G_.h - (rows - 1) * 6) / rows;
      const lastProf = panels.map((p, i) => p.startsWith('prof:') ? i : -1).filter(i => i >= 0).pop();
      panels.forEach((id, i) => panel(g, { x: G_.x + (i % cols) * (pw + 6), y: G_.y + Math.floor(i / cols) * (ph + 6), w: pw, h: ph }, r, d, kf, id, o, i === lastProf, stepTxt));
    }
    if (L.bottom) xyPanel(g, L.bottom, r, kf, o.bottom, o, true);
    if (L.logos) {
      const lg = L.logos; if (DS.logo && DS.logo.complete) g.drawImage(DS.logo, lg.x, lg.y, lg.w, lg.h);
      g.fillStyle = '#5d6b7c'; g.font = '12px Segoe UI, Arial, sans-serif'; g.textAlign = 'left';
      if (lg.text) { g.fillText('OpenSees Studio ' + (OS.APP_VERSION || ''), lg.x, lg.y + 150); g.fillText(`${r.caseType || ''} · ${st.key} · direction ${o.dir}`, lg.x, lg.y + 168); if (o.credit) g.fillText(o.credit, lg.x, lg.y + 186); }
      else { g.font = '15px Segoe UI, Arial, sans-serif'; g.fillText('OpenSees Studio ' + (OS.APP_VERSION || ''), 28, lg.y + lg.h / 2); if (o.credit) g.fillText(o.credit, 28, lg.y + lg.h / 2 + 20); }
    }
  };

  // ---------- window with playback and recording ----------
  DS.open = () => {
    const Pp = P(); if (!Pp || !Pp.R) return OS.say('Run an analysis first (or import results).');
    if (A().mode !== 'post') A().setMode('post');
    const r = Pp.cur(); if (!r || !r.snaps || r.snaps.length < 2) return OS.say('Choose a nonlinear static, pushover or time-history case with stored steps (Analysis Options › Stored steps).');
    if (!DS.logo && OS.LOGOS) { DS.logo = new Image(); DS.logo.src = 'data:image/png;base64,' + OS.LOGOS; }
    // settings: defaults ← saved with the model (File › Save keeps your dashboard layout)
    const def = { title: (r.caseType === 'TimeHistory' ? 'Nonlinear Response History Analysis — ' : r.caseType === 'Pushover' ? 'Pushover Analysis — ' : 'Nonlinear Analysis — ') + (A().M.name || ''),
      caption: '', credit: '', dir: r.dir === 'Y' ? 'Y' : 'X', dur: 20, fps: 30, show3D: true, split: 0.6, cols: 2, showMin: true, showMax: true, showLogos: true,
      panels: ['prof:U', 'prof:D', 'prof:V', 'prof:O'], bottom: r.caseType === 'TimeHistory' ? 'xy:x:ag' : r.curve ? 'xy:roofUx:VX' : 'xy:x:VX', bottomTitle: r.caseType === 'TimeHistory' ? 'Ground Acceleration' : '',
      colMin: '#2b8a3e', colMax: '#c92a2a', colCur: '#3b5bdb', colCurve: '#c2255c', colPoint: '#e00000', colTitle: '#16233a', bg: '#ffffff', fmt: 'land' };
    const o = Object.assign({}, def, A().M.dashboard || {});
    if (!(A().M.dashboard || {}).title) o.title = def.title;
    const q = Pp.st.q && Pp.st.mode === 'contour' ? Pp.st.q : null; if (!o.caption && q && /CrR/.test(q)) o.caption = 'Tensile cracking | of RC members'; else if (!o.caption && q && /YR/.test(q)) o.caption = 'Rebar yielding';
    o.fmtSel = (DS.FMT[o.fmt] || DS.FMT.land)[2];
    const save = () => { A().M.dashboard = OS.clone(o); };
    // a dedicated 3D view at the dashboard size (sharp, same camera direction and display settings as the main view)
    const host = h('div', { style: { position: 'fixed', left: '-12000px', top: '0', width: '1150px', height: '740px' } }, h('canvas')); document.body.append(host);
    const sizeHost = () => { const L_ = DS.layout(o), bx = L_.view || { w: 600, h: 400 }; const k = o.fmt && o.fmt !== 'land' ? 0.72 : 1; /* portrait: render smaller, so legend text comes out larger */ host.style.width = Math.max(200, Math.round(bx.w * k)) + 'px'; host.style.height = Math.max(200, Math.round(bx.h * k)) + 'px'; };
    sizeHost();
    const mv = A().viewer, v = DS.view = new OS.Viewer(host.firstChild, A()); v.dash = true; v.cam.yaw = mv.cam.yaw; v.cam.pitch = mv.cam.pitch; v.opts = Object.assign({}, mv.opts);
    if (mv.overlay) v.overlay = Object.assign(Object.create(mv.overlay), { pick: () => null }); v.resize(); v.fit(); v.dirty = false;
    const cleanup = () => { v.dead = true; host.remove(); DS.view = null; };
    const cv = h('canvas', { width: 1920, height: 1080, style: { maxWidth: '100%', maxHeight: '62vh', display: 'block', margin: '0 auto', background: '#fff', border: '1px solid #b9c2cf' } });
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
      const stream = cv.captureStream(0), track = stream.getVideoTracks()[0], mime = ['video/mp4;codecs=avc1.640028', 'video/mp4;codecs=avc1.42E01E', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find(m => MediaRecorder.isTypeSupported(m));
      const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 12e6 }), chunks = []; rec.ondataavailable = e => e.data.size && chunks.push(e.data); rec.start();
      recB.disabled = true; const frames = Math.max(2, Math.round(o.dur * o.fps));
      for (let f = 0; f <= frames; f++) { sl.value = f / frames * (n - 1) * 100; await setP(f / frames * (n - 1)); track.requestFrame && track.requestFrame(); recB.textContent = `Recording ${Math.round(f / frames * 100)} %`; await new Promise(res => setTimeout(res, 1000 / o.fps)); }
      for (let f = 0; f < o.fps; f++) { track.requestFrame && track.requestFrame(); await new Promise(res => setTimeout(res, 1000 / o.fps)); }
      await new Promise(res => { rec.onstop = res; rec.stop(); }); recB.disabled = false; recB.textContent = '● Record video';
      const mp4 = /mp4/.test(mime), blob = new Blob(chunks, { type: mp4 ? 'video/mp4' : 'video/webm' }); A().download((A().M.name || 'dashboard').replace(/\W+/g, '_') + '_' + st.key + '_' + (o.fmt || 'land') + (mp4 ? '.mp4' : '.webm'), blob, mp4 ? 'video/mp4' : 'video/webm'); if (!mp4) A().toast('Saved as WebM (this system has no MP4 recorder). Instagram/TikTok need MP4: convert with HandBrake or upload via CapCut.', 6000);
    };
    const recB = h('button', { class: 'btn', onclick: record }, '● Record video');
    const png = h('button', { class: 'btn', onclick: () => cv.toBlob(b => A().download((A().M.name || 'dashboard').replace(/\W+/g, '_') + '_dashboard.png', b, 'image/png')) }, 'PNG');
    // ---- settings: layout, panels (each one chosen from the list), bottom strip, colours ----
    const redraw = () => { save(); sizeHost(); setTimeout(() => { v.resize(); v.fit(); setP(+sl.value / 100); }, 30); };
    const choices = DS.choices(r), selOf = (val, on) => { const s_ = h('select', { style: { width: '100%' }, onchange: e => on(e.target.value) }); choices.forEach(([k, l]) => s_.append(h('option', { value: k }, l))); s_.value = val || 'none'; return s_; };
    const plist = h('div');
    const drawList = () => { plist.innerHTML = '';
      (o.panels || []).forEach((p, i) => plist.append(h('div', { style: { display: 'flex', gap: '4px', margin: '3px 0', alignItems: 'center' } }, h('span', { class: 'small', style: { width: '20px' } }, i + 1 + '.'),
        selOf(p, v_ => { o.panels[i] = v_; redraw(); }),
        h('button', { class: 'btn', title: 'Move up', onclick: () => { if (i) { [o.panels[i - 1], o.panels[i]] = [o.panels[i], o.panels[i - 1]]; drawList(); redraw(); } } }, '↑'),
        h('button', { class: 'btn', title: 'Remove', onclick: () => { o.panels.splice(i, 1); drawList(); redraw(); } }, '✕'))));
      plist.append(h('div', { class: 'btns' }, h('button', { class: 'btn', onclick: () => { if ((o.panels || []).length >= 9) return; (o.panels = o.panels || []).push('prof:U'); drawList(); redraw(); } }, '+ Add panel'),
        h('button', { class: 'btn', onclick: () => { o.panels = ['prof:U', 'prof:D', 'prof:V', 'prof:O']; o.cols = 2; drawList(); redraw(); } }, 'Preset: 4 story profiles'),
        h('button', { class: 'btn', onclick: () => { o.panels = ['xy:x:VX', 'xy:x:roofUx', 'xy:roofUx:VX', 'prof:D']; o.cols = 2; drawList(); redraw(); } }, 'Preset: histories + hysteresis'),
        h('button', { class: 'btn', onclick: () => { o.panels = []; drawList(); redraw(); } }, 'Only 3D')));
    };
    drawList();
    const colors = h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '10px' } }, ...[['colMin', 'Minimum'], ['colMax', 'Maximum'], ['colCur', 'Current step'], ['colCurve', 'History curve'], ['colPoint', 'Moving point'], ['colTitle', 'Title'], ['bg', 'Background']].map(([k, l]) =>
      h('label', { class: 'small', style: { display: 'inline-flex', gap: '4px', alignItems: 'center' } }, h('input', { type: 'color', value: o[k], oninput: e => { o[k] = e.target.value; save(); DS.compose(cv, o); } }), l)));
    const frm = OS.Dlg.form(o, [['h_t', 'Text', 'hdr'], ['title', 'Title', 'text'], ['caption', 'Caption under the 3D view (| = new line)', 'text'], ['credit', 'Extra credit line', 'text'],
      ['h_l', 'Layout', 'hdr'], ['fmtSel', 'Video / page format', 'select', Object.entries(DS.FMT).map(([k, v]) => v[2])], ['show3D', 'Show the 3D view', 'check'], ['split', 'Width of the 3D view (fraction)', 'num'], ['cols', 'Panel columns', 'select', [1, 2, 3]], ['dir', 'Direction of the story profiles', 'select', ['X', 'Y']],
      ['showMin', 'Show minimum envelope', 'check'], ['showMax', 'Show maximum envelope', 'check'], ['showLogos', 'Show logos and credits', 'check'],
      ['h_p', 'Playback / video', 'hdr'], ['dur', 'Duration', 'num', 's'], ['fps', 'Video frame rate', 'select', [30, 60]]], () => { const fk = Object.entries(DS.FMT).find(([k, v]) => v[2] === o.fmtSel); if (fk && fk[0] !== o.fmt) { o.fmt = fk[0]; if (o.fmt !== 'land' && (o.panels || []).length > 4) o.panels = o.panels.slice(0, 4); } o.dur = +o.dur || 20; o.fps = +o.fps || 30; o.cols = +o.cols || 2; o.split = Math.max(0.3, Math.min(0.8, +o.split || 0.6)); redraw(); });
    const bottomSel = selOf(o.bottom, v_ => { o.bottom = v_; redraw(); }), bottomTitle = h('input', { value: o.bottomTitle || '', placeholder: '(series name)', oninput: e => { o.bottomTitle = e.target.value; save(); DS.compose(cv, o); } });
    const settings = h('div', { class: 'cols2', style: { gridTemplateColumns: '1fr 1fr', marginTop: '6px' } },
      h('div', {}, frm, h('h4', {}, 'Colours'), colors, h('div', { class: 'btns', style: { marginTop: '8px' } },
        h('button', { class: 'btn', onclick: () => { v.cam.yaw = mv.cam.yaw; v.cam.pitch = mv.cam.pitch; v.fit(); setP(+sl.value / 100); } }, 'Use the camera of the main view'),
        h('button', { class: 'btn', onclick: () => { Object.assign(o, OS.clone(def)); delete A().M.dashboard; drawList(); bottomSel.value = o.bottom; redraw(); } }, 'Reset to default'))),
      h('div', {}, h('h4', {}, 'Panels (right of the 3D view)'), plist, h('h4', {}, 'Bottom strip'), A().row('Series', bottomSel), A().row('Title', bottomTitle),
        h('div', { class: 'small muted' }, 'Every panel and the bottom strip can be any story profile or any step-indexed series of this case (base shear, roof displacement, drift, story values, monitors, energy, hinge counts, ground acceleration) against time / control variable, or a hysteresis. The dashboard layout is saved with the model.')));
    OS.Dlg.open('Response Dashboard — ' + st.key, h('div', {}, cv, h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center', margin: '8px 0' } }, playB, sl, recB, png),
      h('details', { open: true }, h('summary', { class: 'small' }, h('b', {}, 'Customize dashboard')), settings),
      h('div', { class: 'small muted' }, 'The 3D part shows the main view as it is set in Post-processing (scalar contour, damage levels, hinges, deformation scale, camera). Profiles: green = minimum, red = maximum over the whole analysis, blue = current step. Overturning moment = Σ story shear × story height above the level.')),
      [h('button', { class: 'btn', onclick: () => { stop(); cleanup(); OS.Dlg.close(); } }, 'Close')], 'min(1300px,97vw)');
    OS.Dlg._onClose = () => { stop(); cleanup(); };
    setP(st.step < 0 ? n - 1 : st.step + (st.tw || 0));
  };
})(typeof window !== 'undefined' ? window : globalThis);
