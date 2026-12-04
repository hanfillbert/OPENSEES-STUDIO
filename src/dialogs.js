/* OpenSees Studio — Define / Assign / Analyze dialogs */
(function (G) {
  const OS = G.OS, h = OS.h, $ = OS.$;
  const A = () => OS.App, M = () => OS.App.M;
  const getK = (o, k) => k.split('.').reduce((a, p) => a == null ? a : a[p], o);
  const setK = (o, k, v) => { const ps = k.split('.'); let a = o; ps.slice(0, -1).forEach(p => { a[p] = a[p] || {}; a = a[p]; }); a[ps[ps.length - 1]] = v; };

  const OPTL = { ya: 'yes', tidak: 'no', 'rata-rata': 'mean', 'tidak di bawah': 'not below', 'Frame type': 'Frame type', Tumpuan: 'Support', material: 'material' }; // stored values kept for model compatibility
  const D = OS.Dlg = {};
  D.open = (title, body, buttons, wide) => {
    if (D._onClose) { const f = D._onClose; D._onClose = null; f(); }
    // transaction: changes made in a window are kept only with OK / Apply / Save; × or Cancel restores the model as it was
    try { D._tx = JSON.stringify(M()); } catch (e) { D._tx = null; } D._txCommitOnX = !!D._commitOnX; D._commitOnX = false;
    const m = $('#modal'); m.innerHTML = '';
    const dlg = h('div', { class: 'dlg', style: wide ? { width: typeof wide === 'string' ? wide : 'min(1100px,97vw)' } : {} },
      h('div', { class: 'hd' }, h('span', {}, title), h('button', { onclick: () => D.cancel(), title: 'Close without saving the changes' }, '×')), h('div', { class: 'bd' }, body),
      h('div', { class: 'ft' }, ...(buttons || [h('button', { class: 'btn', onclick: () => D.cancel() }, 'Cancel'), h('button', { class: 'btn pri', onclick: () => D.close() }, 'OK')])));
    m.append(dlg); m.classList.add('show');
    { // pop-up window: drag by the title bar (double-click the title to re-center); resize from the lower-right corner
      const hd = dlg.querySelector('.hd');
      hd.onmousedown = (e) => {
        if (e.target.tagName === 'BUTTON') return; e.preventDefault();
        const r = dlg.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
        Object.assign(dlg.style, { position: 'fixed', margin: '0', left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
        const mv = (ev) => { dlg.style.left = Math.max(-r.width + 80, Math.min(innerWidth - 80, ev.clientX - dx)) + 'px'; dlg.style.top = Math.max(0, Math.min(innerHeight - 40, ev.clientY - dy)) + 'px'; };
        const up = () => { removeEventListener('mousemove', mv); removeEventListener('mouseup', up); };
        addEventListener('mousemove', mv); addEventListener('mouseup', up);
      };
      hd.ondblclick = () => { Object.assign(dlg.style, { position: '', left: '', top: '', height: '' }); };
    }
    if (m.classList.contains('docked')) { // drag the top edge to resize the docked editor
      const grip = h('div', { class: 'grip' }); m.append(grip);
      grip.onmousedown = (e) => { const y0 = e.clientY, h0 = m.getBoundingClientRect().height; const mv = (ev) => { m.style.setProperty('--edh', Math.max(140, Math.min(innerHeight * 0.8, h0 - (ev.clientY - y0))) + 'px'); }; const up = () => { removeEventListener('mousemove', mv); removeEventListener('mouseup', up); }; addEventListener('mousemove', mv); addEventListener('mouseup', up); };
    }
    return dlg;
  };
  D.close = () => { if (D._onClose) { const f = D._onClose; D._onClose = null; f(); } $('#modal').classList.remove('show'); $('#modal').innerHTML = ''; A().changed(); };
  D.cancel = () => {
    if (D._txCommitOnX || !D._tx) return D.close();
    let changed = false; try { changed = JSON.stringify(M()) !== D._tx; } catch (e) { /* keep */ }
    const tx = D._tx; D._tx = null;
    if (D._onClose) { const f = D._onClose; D._onClose = null; f(); }
    $('#modal').classList.remove('show'); $('#modal').innerHTML = '';
    if (changed) { A().M = JSON.parse(tx); if (A().sel) A().sel.clear(); A().refreshAll(); A().toast('Changes discarded (closed without OK)'); } else A().changed();
  };
  const btn = (t, fn, cls) => h('button', { class: 'btn ' + (cls || ''), onclick: fn }, t);

  // ---------- generic form ----------
  // field: [key, label, type, options|unit, showFn]
  // Display Units (Options › Display Units) for number inputs whose unit is in kN / m: the value is shown and typed in the
  // chosen units and stored in kN, m (the model and the analysis always stay in kN, m, s). Units in mm, MPa, t, s, rad … are not changed.
  const UDIM = { 'm': [0, 1], 'kN': [1, 0], 'kN/m': [1, -1], 'kN/m²': [1, -2], 'kN/m2': [1, -2], 'kN/m³': [1, -3], 'kN·m': [1, 1], 'kN-m': [1, 1], 'kN·m²': [1, 2], 'm²': [0, 2], 'm⁴': [0, 4] };
  D.unitConv = (txt) => {
    if (!txt || typeof txt !== 'string' || !OS.Tables || !OS.Tables.UNITS) return null;
    const u = OS.Tables.unit(), U = OS.Tables.UNITS[u]; if (!U || u === 'kN, m') return null;
    const m = txt.match(/^(kN\/m²|kN\/m2|kN\/m³|kN\/m|kN·m²|kN·m|kN-m|kN|m²|m⁴|m)(?![a-zA-Zµ])/); if (!m) return null;
    const [a, b] = UDIM[m[1]], [F, Fl, L, Ll] = U, k = Math.pow(F, a) * Math.pow(L, b);
    const pw = (n) => n === 1 ? '' : n === 2 ? '²' : n === 3 ? '³' : n === 4 ? '⁴' : '^' + n;
    const lbl = a === 0 ? Ll + pw(b) : b === 0 ? Fl : b > 0 ? `${Fl}·${Ll}${pw(b)}` : `${Fl}/${Ll}${pw(-b)}`;
    return { k, txt: lbl + txt.slice(m[1].length) };
  };
  D.form = (obj, fields, onChange) => {
    const wrap = h('div', { class: 'frm' });
    const render = () => {
      wrap.innerHTML = '';
      fields.forEach(f => {
        const [key, label, type, opt, show] = f;
        if (show && !show(obj)) return;
        if (type === 'hdr') { wrap.append(h('h4', { style: { margin: '10px 0 4px' } }, label)); return; }
        let inp; const val = getK(obj, key);
        if (type === 'select') {
          const opts = typeof opt === 'function' ? opt(obj) : opt;
          inp = h('select', { onchange: (e) => { setK(obj, key, e.target.value); onChange && onChange(key); render(); } });
          opts.forEach(o => inp.append(h('option', { value: o }, OPTL[o] || o))); inp.value = val;
        } else if (type === 'check') inp = h('input', { type: 'checkbox', checked: !!val, onchange: (e) => { setK(obj, key, e.target.checked); onChange && onChange(key); render(); } });
        else if (type === 'text') inp = h('input', { type: 'text', value: val ?? '', onchange: (e) => { const old = val; setK(obj, key, e.target.value.trim() || old); onChange && onChange(key, old); render(); } });
        else if (type === 'textE') inp = h('input', { type: 'text', value: val ?? '', onchange: (e) => { setK(obj, key, e.target.value.trim()); onChange && onChange(key); render(); } }); // may be emptied (empty = automatic)
        else if (type === 'ro') inp = h('span', {}, typeof opt === 'function' ? opt(obj) : String(val));
        else { const cu = type === 'num' ? D.unitConv(typeof opt === 'function' ? opt(obj) : opt) : null, k = cu ? cu.k : 1;
          inp = h('input', { type: 'number', step: 'any', value: val == null || val === '' ? '' : (k === 1 ? val : +(val * k).toPrecision(10)), onchange: (e) => { setK(obj, key, parseFloat(e.target.value) / k); onChange && onChange(key); render(); } }); }
        const cu0 = type === 'num' ? D.unitConv(typeof opt === 'function' ? opt(obj) : opt) : null;
        const unitTxt = cu0 ? cu0.txt : typeof opt === 'function' ? opt(obj) : opt;
        const unit = type === 'num' && unitTxt ? h('span', { class: 'small muted', style: { marginLeft: '6px', whiteSpace: 'nowrap' } }, unitTxt) : null;
        wrap.append(h('div', { class: 'row' }, h('label', {}, label), unit ? h('div', { style: { display: 'flex', alignItems: 'center' } }, inp, unit) : inp));
      });
    };
    render(); wrap.rerender = render; return wrap;
  };

  // ---------- list editor ("Define …" style) ----------
  D.listEditor = ({ title, list, fields, make, copy, kind, extra, sel, sub, filter }) => {
    const vis = () => filter ? list.filter(filter) : list;
    let cur = (sel && vis().find(x => x.name === sel)) || vis()[0];
    const lst = h('div', { class: 'lst' }), frm = h('div'), ex = h('div');
    const draw = () => {
      lst.innerHTML = '';
      vis().forEach(it => lst.append(h('div', { class: it === cur ? 'sel' : '', onclick: () => { cur = it; draw(); } }, h('span', {}, it.name), h('span', { class: 'c' }, sub ? sub(it) : ''))));
      frm.innerHTML = ''; ex.innerHTML = '';
      if (cur) {
        frm.append(D.form(cur, fields, (key, old) => { if (key === 'name' && old && old !== cur.name) { if (list.filter(x => x.name === cur.name).length > 1) { OS.say('Name already in use'); cur.name = old; } else D.rename(kind, old, cur.name); } draw(); }));
        if (extra) ex.append(extra(cur, draw));
      }
    };
    const uniq = (base) => { let n = base, k = 1; while (list.some(x => x.name === n)) n = base + '_' + (++k); return n; };
    const body = h('div', {},
      h('div', { class: 'le' }, h('div', {}, lst, h('div', { class: 'btns' }, btn('Add', () => { A().snapshot(); const o = make(); o.name = uniq(o.name); list.push(o); cur = o; draw(); }),
        btn('Copy', () => { if (!cur) return; A().snapshot(); const o = OS.clone(cur); o.name = uniq(cur.name + '-copy'); list.push(o); cur = o; draw(); }),
        btn('Delete', () => { if (!cur) return; const used = D.usage(kind, cur.name); const go = () => { A().snapshot(); list.splice(list.indexOf(cur), 1); cur = vis()[0]; draw(); }; if (used) OS.confirm2(`"${cur.name}" is used by ${used}. Delete anyway?`, go); else go(); }, 'dan'))),
        h('div', {}, frm, ex)));
    A().snapshot(); draw();
    D.open(title, body, [btn('Cancel', () => D.cancel()), btn('OK', () => D.close(), 'pri')], true);
  };

  D.usage = (kind, n) => {
    const m = M(); let c = 0;
    if (kind === 'material') c = m.frameSections.filter(s => s.mat === n || s.rebarMat === n).length + m.shellSections.filter(s => s.mat === n || s.rebarMat === n).length;
    if (kind === 'frameSec') c = m.frames.filter(f => f.sec === n).length;
    if (kind === 'shellSec') c = m.areas.filter(a => a.sec === n).length;
    if (kind === 'link') c = m.nodes.filter(x => x.spring === n).length + m.linkEls.filter(l => l.prop === n).length;
    if (kind === 'pattern') c = m.loads.nodal.concat(m.loads.frame, m.loads.area).filter(l => l.pat === n).length;
    if (kind === 'function') c = m.cases.filter(x => x.func === n).length;
    if (kind === 'case') c = m.combos.filter(x => x.items.some(i => i.c === n)).length + m.cases.filter(x => x.prev === n).length;
    const objs = [].concat(m.nodes, m.frames, m.areas, m.linkEls || []);
    if (kind === 'groups') c = objs.filter(o => (o.groups || []).includes(n)).length;
    if (kind === 'piers') c = objs.filter(o => o.pier === n).length;
    if (kind === 'spandrels') c = objs.filter(o => o.spandrel === n).length;
    return c ? c + ' objects' : '';
  };
  D.rename = (kind, a, b) => {
    const m = M();
    if (kind === 'material') { m.frameSections.forEach(s => { if (s.mat === a) s.mat = b; if (s.rebarMat === a) s.rebarMat = b; }); m.shellSections.forEach(s => { if (s.mat === a) s.mat = b; if (s.rebarMat === a) s.rebarMat = b; }); }
    if (kind === 'frameSec') m.frames.forEach(f => { if (f.sec === a) f.sec = b; });
    if (kind === 'shellSec') m.areas.forEach(f => { if (f.sec === a) f.sec = b; });
    if (kind === 'link') { m.nodes.forEach(n => { if (n.spring === a) n.spring = b; }); m.linkEls.forEach(l => { if (l.prop === a) l.prop = b; }); }
    if (kind === 'pattern') { m.loads.nodal.concat(m.loads.frame, m.loads.area).forEach(l => { if (l.pat === a) l.pat = b; }); m.cases.forEach(c => (c.loads || []).forEach(l => { if (l.pat === a) l.pat = b; })); m.massSource.patterns.forEach(p => { if (p.pat === a) p.pat = b; }); }
    if (kind === 'function') m.cases.forEach(c => { if (c.func === a) c.func = b; });
    if (kind === 'case' || kind === 'combo') { m.combos.forEach(c => c.items.forEach(i => { if (i.c === a) i.c = b; })); m.cases.forEach(c => { if (c.prev === a) c.prev = b; }); }
    const objs = [].concat(m.nodes, m.frames, m.areas, m.linkEls || []);
    if (kind === 'groups') { objs.forEach(o => { if (o.groups) o.groups = o.groups.map(g => g === a ? b : g); }); (m.sectionCuts || []).forEach(c => { if (c.group === a) c.group = b; }); }
    if (kind === 'piers') objs.forEach(o => { if (o.pier === a) o.pier = b; });
    if (kind === 'spandrels') objs.forEach(o => { if (o.spandrel === a) o.spandrel = b; });
  };

  // ---------- small chart helper for previews ----------
  D.plot = (cv, series, opt = {}) => {
    const dpr = G.devicePixelRatio || 1, W = cv.clientWidth || 400, H = cv.clientHeight || 200; cv.width = W * dpr; cv.height = H * dpr;
    const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H);
    const all = series.flatMap(s => s.x.map((x, i) => [x, s.y[i]])); if (!all.length) return;
    let x0 = Math.min(...all.map(p => p[0])), x1 = Math.max(...all.map(p => p[0])), y0 = Math.min(0, ...all.map(p => p[1])), y1 = Math.max(0, ...all.map(p => p[1]));
    if (x1 === x0) x1 = x0 + 1; if (y1 === y0) y1 = y0 + 1;
    const L = 52, R = 10, T = 10, B = 28, X = x => L + (x - x0) / (x1 - x0) * (W - L - R), Y = y => T + (1 - (y - y0) / (y1 - y0)) * (H - T - B);
    c.strokeStyle = '#d5dbe3'; c.fillStyle = '#5d6b7c'; c.font = '10px sans-serif'; c.lineWidth = 1;
    for (let k = 0; k <= 4; k++) { const yv = y0 + (y1 - y0) * k / 4, yy = Y(yv); c.beginPath(); c.moveTo(L, yy); c.lineTo(W - R, yy); c.stroke(); c.textAlign = 'right'; c.fillText(fmt(yv), L - 4, yy + 3); const xv = x0 + (x1 - x0) * k / 4; c.textAlign = 'center'; c.fillText(fmt(xv), X(xv), H - B + 13); }
    if (opt.xl) { c.textAlign = 'center'; c.fillText(opt.xl, (L + W - R) / 2, H - 3); }
    if (opt.yl) { c.save(); c.translate(10, (T + H - B) / 2); c.rotate(-Math.PI / 2); c.textAlign = 'center'; c.fillText(opt.yl, 0, 0); c.restore(); }
    c.strokeStyle = '#9aa7b8'; c.beginPath(); c.moveTo(L, Y(0)); c.lineTo(W - R, Y(0)); c.stroke();
    const pal = ['#1663c7', '#d9480f', '#2b8a3e', '#7048e8', '#c2255c', '#0c8599'];
    series.forEach((s, k) => { c.strokeStyle = s.color || pal[k % pal.length]; c.lineWidth = 1.6; c.beginPath(); s.x.forEach((x, i) => i ? c.lineTo(X(x), Y(s.y[i])) : c.moveTo(X(x), Y(s.y[i]))); c.stroke(); });
    if (series.length > 1) series.forEach((s, k) => { c.fillStyle = s.color || pal[k % pal.length]; c.textAlign = 'left'; c.fillText(s.name || '', L + 8, T + 12 + k * 12); });
  };
  const fmt = (v) => { const a = Math.abs(v); return a === 0 ? '0' : a >= 1e4 || a < 1e-3 ? v.toExponential(1) : a >= 100 ? v.toFixed(0) : a >= 1 ? v.toFixed(2) : v.toFixed(4); };
  OS.fmt = fmt;

  // ---------- Define: materials ----------
  // interactive x–y plot with hover read-out (used by material / section tests)
  OS.Plot = (cv, series, opt = {}) => {
    const st = { hit: null }; cv._plot = { series, opt };
    const draw = () => {
      const dpr = G.devicePixelRatio || 1, W = cv.clientWidth || 420, H = cv.clientHeight || 260; cv.width = W * dpr; cv.height = H * dpr;
      const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.fillStyle = '#fff'; c.fillRect(0, 0, W, H);
      const pts = series.flatMap(s => s.x.map((x, i) => [x, s.y[i]])).filter(p => isFinite(p[0]) && isFinite(p[1])); if (!pts.length) return;
      let x0 = Math.min(...pts.map(p => p[0])), x1 = Math.max(...pts.map(p => p[0])), y0 = Math.min(...pts.map(p => p[1])), y1 = Math.max(...pts.map(p => p[1]));
      if (opt.zero !== false) { x0 = Math.min(0, x0); x1 = Math.max(0, x1); y0 = Math.min(0, y0); y1 = Math.max(0, y1); }
      if (x1 - x0 < 1e-15) x1 = x0 + 1; if (y1 - y0 < 1e-15) y1 = y0 + 1; const py = (y1 - y0) * 0.06; y0 -= py; y1 += py;
      const L = 60, R = 12, T = 12, B = 34, X = v => L + (v - x0) / (x1 - x0) * (W - L - R), Y = v => T + (1 - (v - y0) / (y1 - y0)) * (H - T - B);
      st.X = X; st.Y = Y;
      c.font = '10px Segoe UI, sans-serif'; c.strokeStyle = '#e4e8ee'; c.fillStyle = '#5d6b7c'; c.lineWidth = 1;
      for (let k = 0; k <= 5; k++) { const yv = y0 + (y1 - y0) * k / 5, yy = Y(yv); c.beginPath(); c.moveTo(L, yy); c.lineTo(W - R, yy); c.stroke(); c.textAlign = 'right'; c.fillText(fmt(yv), L - 4, yy + 3); const xv = x0 + (x1 - x0) * k / 5, xx = X(xv); c.beginPath(); c.moveTo(xx, T); c.lineTo(xx, H - B); c.stroke(); c.textAlign = 'center'; c.fillText(fmt(xv), xx, H - B + 13); }
      c.strokeStyle = '#8795a8'; c.beginPath(); if (y0 < 0 && y1 > 0) { c.moveTo(L, Y(0)); c.lineTo(W - R, Y(0)); } if (x0 < 0 && x1 > 0) { c.moveTo(X(0), T); c.lineTo(X(0), H - B); } c.stroke();
      c.fillStyle = '#3a4757'; c.textAlign = 'center'; if (opt.xl) c.fillText(opt.xl, (L + W - R) / 2, H - 6); if (opt.yl) { c.save(); c.translate(11, (T + H - B) / 2); c.rotate(-Math.PI / 2); c.fillText(opt.yl, 0, 0); c.restore(); }
      series.forEach((s, k) => { c.strokeStyle = s.color || '#d00'; c.lineWidth = s.w || 1.6; c.setLineDash(s.dash || []); c.beginPath(); s.x.forEach((x, i) => i ? c.lineTo(X(x), Y(s.y[i])) : c.moveTo(X(x), Y(s.y[i]))); c.stroke(); c.setLineDash([]); if (s.pts) { c.fillStyle = s.color; s.x.forEach((x, i) => { c.beginPath(); c.arc(X(x), Y(s.y[i]), 2.2, 0, 7); c.fill(); }); } });
      series.forEach((s, k) => { if (!s.name) return; c.fillStyle = s.color || '#d00'; c.fillRect(L + 8, T + 6 + k * 13, 12, 3); c.fillStyle = '#3a4757'; c.textAlign = 'left'; c.fillText(s.name, L + 24, T + 10 + k * 13); });
      if (st.hit) { c.fillStyle = '#111'; c.beginPath(); c.arc(X(st.hit.x), Y(st.hit.y), 3.5, 0, 7); c.fill(); }
    };
    cv.onmousemove = (e) => { if (!st.X) return; const r = cv.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top; let best = null, bd = 25; series.forEach(s => s.x.forEach((x, i) => { const d = Math.hypot(st.X(x) - px, st.Y(s.y[i]) - py); if (d < bd) { bd = d; best = { x, y: s.y[i], s: s.name || '' }; } })); st.hit = best; draw(); if (opt.onHover) opt.onHover(best); };
    cv.onmouseleave = () => { st.hit = null; draw(); if (opt.onHover) opt.onHover(null); };
    setTimeout(draw, 20); return { draw };
  };

  // export the curves of an OS.Plot canvas (with the backbone of every series when asked) to Excel
  OS.exportPlot = (cv, name, withBB) => {
    const p = cv && cv._plot; if (!p) return OS.say('Nothing plotted yet.');
    let ser = p.series.filter(s => s.x && s.x.length);
    if (withBB) ser = ser.concat(ser.filter(s => s.x.length > 2).map(s => Object.assign({ name: (s.name || '') + ' backbone' }, OS.backbone(s.x, s.y))));
    OS.XLSX.save(name, [{ name: 'Curves', rows: OS.XLSX.fromSeries(ser, p.opt.xl, p.opt.yl) }]);
  };

  // ---------- Define: materials (eSEES-style: model list, arguments, cyclic test, OpenSees command) ----------
  // Uniaxial (1D force–deformation) materials grouped by what they are used for. Same OpenSees command family
  // (uniaxialMaterial) as concrete and steel, but here the "stress–strain" is M–θ, F–Δ, F–v … in kN, m, rad, s.
  OS.UNI_CATS = {
    'Plastic hinge (M–θ)': { models: ['IMKPeakOriented', 'ModIMKPeakOriented', 'Hysteretic', 'Pinching4', 'Steel01', 'Steel02', 'ElasticPP', 'MultiLinear'], x: 'rotation θ (rad)', y: 'moment M (kNm)', E: 'kNm/rad' },
    'Spring / link / isolator (F–Δ)': { models: ['Elastic', 'ElasticPP', 'Steel01', 'Steel02', 'BoucWen', 'MultiLinear', 'Hysteretic'], x: 'deformation Δ (m)', y: 'force F (kN)', E: 'kN/m' },
    'Gap / contact / impact': { models: ['ElasticPPGap', 'ENT'], x: 'deformation Δ (m)', y: 'force F (kN)', E: 'kN/m' },
    'Damper (F–velocity)': { models: ['ViscousDamper'], x: 'deformation Δ (m)', y: 'force F (kN)', E: 'kN/m' },
    'Wrapper (failure limit)': { models: ['MinMax'], x: 'deformation', y: 'force', E: '' },
    'Legacy: raw σ–ε (use Define › Material instead)': { models: ['Concrete01', 'Concrete02', 'Concrete04', 'SteelMPF'], x: 'strain', y: 'stress (kN/m²)', E: 'kN/m²' },
  };
  OS.uniCat = (Mdl, o) => {
    if (o.cat && OS.UNI_CATS[o.cat]) return o.cat;
    const C = Object.keys(OS.UNI_CATS), hinge = (Mdl.frameSections || []).some(s => s.hingeMat === o.name || s.hingeMat2 === o.name) || /IMK/.test(o.model || '');
    const link = (Mdl.links || []).some(l => JSON.stringify(l).includes('"' + o.name + '"'));
    if (hinge && OS.UNI_CATS[C[0]].models.includes(o.model)) return C[0];
    if (link && OS.UNI_CATS[C[1]].models.includes(o.model)) return C[1];
    return C.find(c => OS.UNI_CATS[c].models.includes(o.model)) || C[1];
  };
  D.uniaxial = (sel) => D.materials(sel, true);
  D.materials = (sel, uni) => {
    if (!uni && sel && (OS.matByName(M(), sel) || {}).type === 'Uniaxial') uni = true;
    const isC = o => o.type === 'Concrete', isS = o => o.type === 'Rebar' || o.type === 'Steel', isU = o => o.type === 'Uniaxial';
    const UC = o => OS.UNI_CATS[OS.uniCat(M(), o)] || {};
    const mdl = (...ms) => o => ms.includes(o.model);
    const UN = (o) => isU(o) ? '' : 'MPa';
    D.listEditor({
      title: uni ? 'Define Hinges, Springs, Gaps & Dampers — uniaxial force–deformation laws (kN, m, rad, s)' : 'Define Materials — concrete & steel stress–strain (MPa) for fibers, shells and elastic members',
      list: M().materials, filter: x => uni ? x.type === 'Uniaxial' : x.type !== 'Uniaxial', kind: 'material', sel,
      sub: o => uni ? `${OS.uniCat(M(), o).split(' (')[0]} · ${o.model}` : `${o.type} · ${o.model}`,
      make: () => uni ? { name: 'Hinge1', type: 'Uniaxial', cat: 'Plastic hinge (M–θ)', model: 'IMKPeakOriented' }
        : ({ name: 'fc35', type: 'Concrete', model: 'Concrete02', fc: 35, E: +(4700 * Math.sqrt(35)).toFixed(0), nu: 0.2, gamma: 24, ec0: 0.002, ecu: 0.0035, ftRatio: 0.1, lambda: 0.1, fcuRatio: 0.2 }),
      fields: [['name', 'Name', 'text'],
        uni ? ['cat', 'Used as', 'select', o => Object.keys(OS.UNI_CATS).filter((c, i, a) => i < a.length - 1 || OS.uniCat(M(), o) === c)] : ['type', 'Type', 'select', ['Concrete', 'Rebar', 'Steel']],
        ['model', 'Model OpenSees (uniaxialMaterial)', 'select', o => isU(o) ? (UC(o).models || ['Elastic']) : (OS.Mat.models[o.type] || ['Elastic'])],
        ['E', 'Modulus E', 'num', o => isU(o) ? (UC(o).E || '') : 'MPa', o => !(isU(o) && ['IMKPeakOriented', 'ModIMKPeakOriented', 'Pinching4', 'BoucWen', 'MultiLinear', 'ViscousDamper', 'MinMax'].includes(o.model))], ['nu', 'Poisson ν', 'num', '', o => !isU(o)], ['gamma', 'Unit weight', 'num', 'kN/m³', o => !isU(o)],
        ['hdr', 'Concrete arguments', 'hdr', null, mdl('Concrete01', 'Concrete02')], ['fc', "f'c (compression, positive)", 'num', UN, mdl('Concrete01', 'Concrete02')], ['ec0', "εc0 at f'c", 'num', '', mdl('Concrete01', 'Concrete02')],
        ['fcuRatio', "fcu / f'c (residual)", 'num', '', mdl('Concrete01', 'Concrete02')], ['ecu', 'εcu (crushing)', 'num', '', mdl('Concrete01', 'Concrete02')],
        ['ftRatio', "ft / f'c", 'num', '', mdl('Concrete02')], ['lambda', 'λ (unloading ratio)', 'num', '', mdl('Concrete02')], ['Ets', 'Ets softening (0 = ft/0.002)', 'num', UN, mdl('Concrete02')],
        ['hdr', 'Steel arguments', 'hdr', null, mdl('Steel01', 'Steel02')], ['fy', 'fy', 'num', UN, mdl('Steel01', 'Steel02')], ['fu', 'fu (info)', 'num', UN, o => isS(o) && !(OS.Mat.schema[o.model] || []).some(x => x[0] === 'fu')], ['b', 'b = Esh/E0', 'num', '', mdl('Steel01', 'Steel02')],
        ['R0', 'R0', 'num', '', mdl('Steel02')], ['cR1', 'cR1', 'num', '', mdl('Steel02')], ['cR2', 'cR2', 'num', '', mdl('Steel02')],
        ['epsyP', 'εy positive', 'num', '', mdl('ElasticPP')], ['epsyN', 'εy negative', 'num', '', mdl('ElasticPP')],
        ['Fy', 'Fy (yield force, sign = gap direction)', 'num', '', mdl('ElasticPPGap')], ['gap', 'gap (sign = direction)', 'num', '', mdl('ElasticPPGap')],
        ['hdr', 'Hysteretic: envelope (+)', 'hdr', null, mdl('Hysteretic')], ['s1p', 's1p', 'num', '', mdl('Hysteretic')], ['e1p', 'e1p', 'num', '', mdl('Hysteretic')], ['s2p', 's2p', 'num', '', mdl('Hysteretic')], ['e2p', 'e2p', 'num', '', mdl('Hysteretic')], ['s3p', 's3p', 'num', '', mdl('Hysteretic')], ['e3p', 'e3p', 'num', '', mdl('Hysteretic')],
        ['hdr', 'Hysteretic: envelope (−)', 'hdr', null, mdl('Hysteretic')], ['s1n', 's1n', 'num', '', mdl('Hysteretic')], ['e1n', 'e1n', 'num', '', mdl('Hysteretic')], ['s2n', 's2n', 'num', '', mdl('Hysteretic')], ['e2n', 'e2n', 'num', '', mdl('Hysteretic')], ['s3n', 's3n', 'num', '', mdl('Hysteretic')], ['e3n', 'e3n', 'num', '', mdl('Hysteretic')],
        ['pinchX', 'pinchX', 'num', '', mdl('Hysteretic')], ['pinchY', 'pinchY', 'num', '', mdl('Hysteretic')], ['damage1', 'damage1', 'num', '', mdl('Hysteretic')], ['damage2', 'damage2', 'num', '', mdl('Hysteretic')], ['beta', 'beta', 'num', '', mdl('Hysteretic')]]
        .concat(...Object.entries(OS.Mat.schema).map(([md, sc]) => [['hdr', 'Arguments of ' + md + ' (order as in the OpenSees documentation)', 'hdr', null, mdl(md)]].concat(sc.filter(([k]) => k !== 'E').map(([k, lab, d, st]) =>
          k === 'inner' ? [k, lab, 'select', o => M().materials.filter(x => x.name !== o.name && x.model !== 'MinMax').map(x => x.name), mdl(md)]
          : k === 'dmgType' ? [k, lab, 'select', ['energy', 'cycle'], mdl(md)]
          : k === 'frpMode' ? [k, lab, 'select', ['JacketC', 'Ultimate', 'None'], mdl(md)]
          : k === 'pts' ? [k, lab, 'text', null, mdl(md)]
          : OS.Mat.choices && OS.Mat.choices[k] ? [k, lab, 'select', OS.Mat.choices[k], mdl(md)]
          : [k, lab, 'num', st ? UN : '', mdl(md)])))),
      extra: (o, redraw) => {
        // defaults when switching type / model
        const dflt = { Concrete02: { fc: 30, ec0: 0.002, ecu: 0.0035, fcuRatio: 0.2, ftRatio: 0.1, lambda: 0.1 }, Concrete01: { fc: 30, ec0: 0.002, ecu: 0.0035, fcuRatio: 0.2 }, Steel02: { fy: 420, b: 0.01, R0: 18, cR1: 0.925, cR2: 0.15 }, Steel01: { fy: 420, b: 0.01 }, ElasticPP: { epsyP: 0.01, epsyN: -0.01 }, ElasticPPGap: { Fy: -100, gap: -0.01 },
          Hysteretic: { s1p: 100, e1p: 0.01, s2p: 120, e2p: 0.05, s3p: 40, e3p: 0.1, s1n: -100, e1n: -0.01, s2n: -120, e2n: -0.05, s3n: -40, e3n: -0.1, pinchX: 0.8, pinchY: 0.2, damage1: 0, damage2: 0, beta: 0 } };
        if (isU(o)) { const c = OS.uniCat(M(), o); if (o.cat !== c) o.cat = c; if (!OS.UNI_CATS[c].models.includes(o.model)) { o.model = OS.UNI_CATS[c].models[0]; setTimeout(redraw, 0); } }
        else if (!(OS.Mat.models[o.type] || []).includes(o.model)) { o.model = (OS.Mat.models[o.type] || ['Elastic'])[0]; setTimeout(redraw, 0); }
        const sd = {}; (OS.Mat.schema[o.model] || []).forEach(([k, , d]) => { if (k !== 'E' && k !== 'inner') sd[k] = d; }); if (o.model === 'MinMax' && !o.inner) { const c = M().materials.find(x => x.name !== o.name && x.model !== 'MinMax'); if (c) sd.inner = c.name; }
        if (o.model === 'UVCuniaxial' && OS.Mat.uvcPresets[o.uvcPreset] && o._uvcApplied !== o.uvcPreset) { OS.Mat.uvcKeys.forEach((k, i) => { o[k] = OS.Mat.uvcPresets[o.uvcPreset][i]; }); o._uvcApplied = o.uvcPreset; setTimeout(redraw, 0); }
        let ch = false; Object.entries(Object.assign(sd, dflt[o.model] || {})).forEach(([k, v]) => { if (o[k] === undefined) { o[k] = v; ch = true; } }); if (o.E === undefined) { o.E = isC(o) ? 25743 : isU(o) ? 1e4 : 200000; ch = true; } if (ch) setTimeout(redraw, 0);
        const p = o.proto = o.proto || OS.Mat.defaultProto(o);
        // ---- parameter calculator: a few inputs → every argument of the chosen model (with the formulas used)
        let calcBox = null;
        if (o.autoFrom) calcBox = h('div', { class: 'note' }, `This plastic-hinge material is generated automatically by frame section '${o.autoFrom}' (Behavior = Hinge, Hinge properties = Automatic IMK from this section). Edit ν, L, θu or the reinforcement there — changes made here are overwritten the next time that section is opened. To keep your own values, set that section to 'Choose a material' first.`);
        if (!o.autoFrom && o.model !== 'UVCuniaxial' && (isC(o) || isS(o) || isU(o))) {   // UVC: the calibrated presets replace the calculator
          // saved with the material: inputs, overrides (key → value the user wants instead of the generated one), auto flag
          const cs = o.calc = o.calc || {};
          const ci = cs.in = cs.in || (isC(o) ? { fc: o.fc || 30, EcRule: OS.Mat.EcRules[0], ftRule: OS.Mat.ftRules[0], ec0Rule: OS.Mat.ec0Rules[1], ecu: 0.0035, wc: 2400 }
            : isS(o) ? { grade: 'BJTS 420B', fy: o.fy || 420, fu: o.fu || 525, Es: 200000 }
            : { src: M().frameSections.filter(x => ['RectRC', 'CircRC'].includes(x.shape)).map(x => x.name).length ? 'RC frame section (Haselton & Deierlein)' : 'Direct input', sec: (M().frameSections.filter(x => ['RectRC', 'CircRC'].includes(x.shape)).map(x => x.name))[0] || '', nu: 0.1, sTie: 100, legsX: 2, L: 3.5, n: 10, thu: 0.2, axis: 'z',
                Fy: 300, dy: 0.005, McMy: 1.15, thp: 0.03, thpc: 0.1, res: 0.2, lam: 1, Fd: 500, vref: 0.5, alphaV: 0.35, Kel: 100000, gap: 0.01, conf: 1 });
          const CI = () => Object.assign({ _Mdl: M() }, ci);
          const ovr = cs.ovr = cs.ovr || {}; if (cs.auto === undefined) cs.auto = false;
          const labelOf = k => { const sc = (OS.Mat.schema[o.model] || []).find(x => x[0] === k); return sc ? sc[1] : ({ fc: "f'c", E: 'Modulus E', ec0: "εc0 at f'c", ecu: 'εcu (crushing)', ftRatio: "ft / f'c", fcuRatio: "fcu / f'c", lambda: 'λ (unloading)', nu: 'Poisson ν', gamma: 'Unit weight', fy: 'fy', fu: 'fu', b: 'b = Esh/E', R0: 'R0', cR1: 'cR1', cR2: 'cR2' }[k] || k); };
          const relevant = k => k in o || (OS.Mat.schema[o.model] || []).some(x => x[0] === k) || ['fc', 'E', 'ec0', 'ecu', 'ftRatio', 'nu', 'gamma', 'fy', 'fu', 'b'].includes(k);
          const apply = (silent) => { const r = OS.Mat.calc(o, CI()); const set = {}; Object.entries(r.set).forEach(([k, v]) => { if (relevant(k)) set[k] = k in ovr ? ovr[k] : v; }); if (!silent) A().snapshot(); Object.assign(o, set); return r; };
          const out = h('div', { class: 'small', style: { marginTop: '4px' } }), tbl = h('table', { class: 't', style: { marginTop: '6px', width: '100%' } });
          const draw = () => {
            const r = OS.Mat.calc(o, CI()); out.innerHTML = ''; r.notes.forEach(t => out.append(h('div', {}, '• ' + t)));
            tbl.innerHTML = ''; tbl.append(h('tr', {}, h('th', {}, 'Parameter'), h('th', {}, 'Generated'), h('th', {}, 'Override'), h('th', {}, 'Value used')));
            Object.entries(r.set).filter(([k]) => relevant(k)).forEach(([k, v]) => {
              const on = k in ovr, fmt_ = x => typeof x === 'number' ? +x.toPrecision(5) : x;
              const inp = h('input', { type: 'number', step: 'any', value: on ? ovr[k] : fmt_(v), disabled: !on, style: { width: '110px' }, onchange: e => { ovr[k] = parseFloat(e.target.value); if (cs.auto) { apply(); redraw(); } } });
              const cb = h('input', { type: 'checkbox', checked: on, title: 'Keep my own value for this parameter', onchange: e => { if (e.target.checked) ovr[k] = +(o[k] ?? v); else delete ovr[k]; if (cs.auto) { apply(); redraw(); } else draw(); } });
              tbl.append(h('tr', {}, h('td', {}, labelOf(k)), h('td', {}, String(fmt_(v))), h('td', { style: { textAlign: 'center' } }, cb), h('td', {}, inp)));
            });
          };
          const fields = isC(o) ? [['fc', "f'c (cylinder)", 'num', 'MPa'], ['EcRule', 'Ec', 'select', OS.Mat.EcRules], ['wc', 'Unit weight wc', 'num', 'kg/m³', x => x.EcRule === OS.Mat.EcRules[1]],
            ['ftRule', 'Tensile strength ft', 'select', OS.Mat.ftRules], ['ec0Rule', "Strain at f'c (εc0)", 'select', OS.Mat.ec0Rules], ['ecu', 'Crushing strain εcu', 'num', '0.003 SNI · 0.0035 EC2']]
            : isS(o) ? [['grade', 'Grade', 'select', Object.keys(OS.Mat.rebarGrades)], ['fy', 'fy', 'num', 'MPa', x => x.grade === 'Custom'], ['fu', 'fu', 'num', 'MPa', x => x.grade === 'Custom'], ['Es', 'Es', 'num', 'MPa']]
            : o.model === 'ViscousDamper' ? [['Fd', 'Damper force Fd at the reference velocity', 'num', 'kN'], ['vref', 'Reference velocity v', 'num', 'm/s'], ['alphaV', 'Velocity exponent α', 'num', '0.3–1'], ['Kel', 'Axial stiffness of damper + brace', 'num', 'kN/m']]
            : o.model === 'MinMax' ? [['conf', 'Wrapped concrete is confined (1 = no, >1 = yes)', 'num']]
            : (() => { const hc = OS.uniCat(M(), o) === 'Plastic hinge (M–θ)'; if (!hc && ci.src !== 'Direct input') ci.src = 'Direct input';
                const rcS = x => hc && x.src === 'RC frame section (Haselton & Deierlein)', dir = x => !rcS(x);
                return [['src', 'Backbone from', 'select', hc ? ['RC frame section (Haselton & Deierlein)', 'Direct input'] : ['Direct input']], ['sec', 'RC frame section', 'select', () => M().frameSections.filter(x => ['RectRC', 'CircRC'].includes(x.shape)).map(x => x.name), rcS],
                  ['nu', 'Axial load ratio ν = P/(Ag f′c)', 'num', '', rcS], ['axis', 'Bending axis', 'select', ['z', 'y'], rcS], ['sTie', 'Tie spacing s', 'num', 'mm', rcS], ['legsX', 'Tie legs (shear direction)', 'num', '', rcS],
                  ['L', 'Member length L (shear span L/2)', 'num', 'm', rcS], ['n', 'Stiffness factor n (spring = (n+1)·6EI/L)', 'num', '10', rcS],
                  ['Fy', 'Yield force / moment Fy', 'num', 'kN or kNm', dir], ['dy', 'Yield deformation dy', 'num', 'm or rad', dir], ['McMy', 'Capping / yield Fc/Fy', 'num', '', dir], ['thp', 'Pre-capping plastic deformation θp', 'num', '', dir], ['thpc', 'Post-capping deformation θpc', 'num', '', dir], ['lam', 'Cyclic deterioration Λ', 'num', '', dir],
                  ['thu', 'Ultimate deformation θu', 'num', ''], ['res', 'Residual / yield', 'num', ''], ['gap', 'Gap', 'num', 'm', () => o.model === 'ElasticPPGap']]; })();
          const autoCb = h('label', { class: 'small', style: { marginLeft: '10px' } }, h('input', { type: 'checkbox', checked: !!cs.auto, onchange: e => { cs.auto = e.target.checked; if (cs.auto) { apply(); redraw(); } } }), ' Auto-generate when an input changes (overrides are kept)');
          calcBox = h('details', { open: true, style: { margin: '4px 0 8px', border: '1px solid var(--line, #ddd)', borderRadius: '6px', padding: '4px 8px' } },
            h('summary', { style: { cursor: 'pointer', fontWeight: 600 } }, 'Parameter calculator — generate all ' + o.model + ' arguments'),
            D.form(ci, fields, () => { if (cs.auto) { apply(); redraw(); } else draw(); }),
            h('div', { class: 'btns' }, btn('Generate parameters', () => { apply(); redraw(); setTimeout(() => A().toast('Parameters generated for ' + o.model + (Object.keys(ovr).length ? ` (${Object.keys(ovr).length} override${Object.keys(ovr).length > 1 ? 's' : ''} kept)` : '')), 50); }, 'pri'),
              btn('Clear overrides', () => { Object.keys(ovr).forEach(k => delete ovr[k]); draw(); }), autoCb),
            tbl, out);
          draw();
        }
        const box = h('div'); const cv = h('canvas', { class: 'prev', style: { height: '280px' } }); const rd = h('div', { class: 'small muted', style: { minHeight: '16px' } });
        const R = A().R, osc = R && R.tests && R.tests.materials && R.tests.materials[o.name];
        const run = () => {
          const series = []; let t = null;
          if (OS.Mat.preview.has(o.model)) { t = OS.Mat.test(o, p); if (t) series.push({ x: t.x, y: t.y, color: '#d00000', name: 'Preview (JS port of OpenSees)' }); }
          if (!t) { const bb = OS.Mat.backbone(o); if (bb) series.push({ x: bb.x, y: bb.y, color: '#1f6feb', dash: [2, 2], w: 1.6, name: 'Backbone (envelope) from arguments' }); }
          if (osc) series.push({ x: osc.x, y: osc.y, color: '#111', dash: [5, 3], w: 1.4, name: 'OpenSees (runner result)' });
          if (!series.length) { cv.getContext('2d').clearRect(0, 0, 9999, 9999); rd.textContent = 'The cyclic preview of this model is computed by OpenSees: run the analysis, then import the results.'; return; }
          if (!t && !osc) rd.textContent = 'Blue line = backbone from the arguments. The cyclic loop is computed by OpenSees (testUniaxialMaterial) when the runner executes.';
          OS.Plot(cv, series, { xl: isU(o) ? UC(o).x : 'strain', yl: isU(o) ? UC(o).y : 'stress (MPa)', onHover: (hh) => { rd.textContent = hh ? `${hh.s}: x = ${fmt(hh.x)}, y = ${fmt(hh.y)}` : (t ? `min ${fmt(Math.min(...t.y))} · max ${fmt(Math.max(...t.y))}` : ''); } });
          if (t) rd.textContent = `min ${fmt(Math.min(...t.y))} · max ${fmt(Math.max(...t.y))}` + (osc ? '' : ' · the black OpenSees curve appears after importing results');
        };
        const pf = D.form(p, [['mode', 'Protocol', 'select', ['full', 'mono']], ['A', 'Max amplitude', 'num', isU(o) ? UC(o).x : 'strain'], ['n', 'Number of cycles', 'num', '', x => x.mode === 'full'], ['pos', 'Positive side ratio', 'num', '', x => x.mode === 'full'], ['neg', 'Negative side ratio', 'num', '', x => x.mode === 'full']], () => run());
        const d = OS.Mat.uniax(o);
        const fa = a => a.map(v => typeof v === 'number' ? +v.toPrecision(6) : typeof v === 'string' ? `'${v}'` : v).join(', ');
        const cmd = d.pre ? `ops.uniaxialMaterial('${d.pre.type}', tag0, ${fa(d.pre.args)})  # N, mm, MPa\nops.uniaxialMaterial('${d.type}', tag, tag0, ${fa(d.args)})  # MPa -> kN/m²`
          : `ops.uniaxialMaterial('${d.type}', tag, ${fa(d.args)})`;
        const legacy = isU(o) && /^Legacy/.test(OS.uniCat(M(), o)) ? h('div', { class: 'note' }, 'Legacy: this is a concrete/steel stress–strain law entered in raw kN/m² without unit conversion or confinement. For fiber sections use Define › Material (type Concrete / Rebar / Steel) instead. Kept only so older models still run.') : null;
        const imkTip = (!o.autoFrom && isU(o) && /IMK/.test(o.model || '')) ? h('div', { class: 'note' }, 'Tip: for RC beam/column hinges you do not need to create this material by hand. Open Define › Frame Sections, set Behavior = Hinge and keep "Automatic IMK from this section" — the IMK material is generated from that section and kept up to date. Use this dialog for direct input or for hinges that are not RC sections.') : null;
        box.append(...[h('div', { class: 'note' }, OS.Mat.info[o.model] || ''), legacy, imkTip, calcBox].filter(Boolean), h('h4', {}, 'Material test (FullCycle / Monotonic)'), cv, rd,
          h('div', { class: 'cols2' }, pf, h('div', {}, h('div', { class: 'small muted' }, 'Generated OpenSees command (kN, m):'), h('div', { class: 'code', style: { fontSize: '11px' } }, cmd), h('div', { class: 'btns' }, btn('Copy command', () => D.copyText(cmd)), btn('Curve → Excel', () => OS.exportPlot(cv, o.name + '_' + o.model + '_test', true)), isC(o) ? btn("E = 4700√f'c", () => { o.E = +(4700 * Math.sqrt(o.fc)).toFixed(0); redraw(); }) : null))),
          isC(o) && o.model === 'Concrete02' ? h('div', { class: 'small muted' }, "Note: Concrete02 uses the initial stiffness 2f'c/εc0 (from its arguments), not E above. E is used for elastic sections and shells.") :'');
        setTimeout(run, 30);
        return box;
      },
    });
  };
  OS.stressStrain = (o) => { const t = OS.Mat.test(o, { mode: 'mono', A: o.type === 'Concrete' ? 0.0035 : 0.05, n: 1, pos: o.type === 'Concrete' ? 0 : 1, neg: o.type === 'Concrete' ? 1 : 0 }); return t ? { x: t.x, y: t.y, name: o.name } : { x: [0], y: [0] }; };

  // ---------- Define: frame sections ----------
  D.frameSections = (sel) => {
    const rc = o => o.shape === 'RectRC' || o.shape === 'CircRC' || o.shape === 'PolyRC';
    const shp = (...s) => o => s.includes(o.shape);
    const concrete = () => M().materials.filter(m => m.type === 'Concrete').map(m => m.name), steel = () => M().materials.filter(m => m.type !== 'Concrete').map(m => m.name), rebar = () => M().materials.filter(m => m.type === 'Rebar' || m.type === 'Steel').map(m => m.name);
    D.listEditor({
      title: 'Define Frame Sections', list: M().frameSections, kind: 'frameSec', sel, sub: o => `${o.shape} · ${o.behavior}`,
      make: () => ({ name: 'K500x500', shape: 'RectRC', mat: concrete()[0] || 'fc30', rebarMat: rebar()[0] || 'BJTS420', b: 500, h: 500, cover: 40, nbH: 4, nbB: 4, dia: 22, tie: 10, behavior: 'Fiber', confK: 1.3, mod: { A: 1, I2: 0.7, I3: 0.7, J: 1 } }),
      fields: [['name', 'Name', 'text'], ['shape', 'Shape', 'select', ['RectRC', 'CircRC', 'PolyRC', 'ISteel', 'Box', 'Pipe', 'Rect', 'Circ', 'General']],
        ['pts', 'Outline "y z; y z; …" (mm, local 2/3)', 'text', null, shp('PolyRC')], ['bars', 'Bars "y z d; …" (mm)', 'text', null, shp('PolyRC')],
        ['mat', 'Material', 'select', o => (rc(o) || o.shape === 'Rect' || o.shape === 'Circ' || o.shape === 'General') ? M().materials.map(m => m.name) : steel()],
        ['behavior', 'Behavior', 'select', ['Elastic', 'Fiber', 'Hinge', 'Truss']],
        ['hdr', 'Bracing (Brace frames only)', 'hdr', null, o => o.behavior === 'Fiber'],
        ['brb', 'Buckling-restrained brace (BRB, truss with the yielding core)', 'select', ['tidak', 'ya'], o => o.behavior === 'Truss'],
        ['brbAsc', 'BRB core area Asc', 'num', 'mm² (0 = section area)', o => o.brb === 'ya'], ['brbKF', 'Stiffness modification factor KF', 'num', 'default 1.4 (from the BRB supplier)', o => o.brb === 'ya'],
        ['brbLc', 'Yielding core length / brace length', 'num', 'default 0.7', o => o.brb === 'ya'], ['brbRy', 'Ry of the core steel', 'num', 'default 1.0', o => o.brb === 'ya'],
        ['brbOmega', 'Strain-hardening adjustment ω (tests)', 'num', 'from qualification tests', o => o.brb === 'ya'], ['brbBeta', 'Compression adjustment β (tests)', 'num', 'from qualification tests', o => o.brb === 'ya'],
        ['buckle', 'Buckling brace (imperfection + corotational)', 'select', ['tidak', 'ya'], o => o.behavior === 'Fiber'],
        ['nSub', 'Sub-elements', 'num', '', o => o.behavior === 'Fiber' && o.buckle === 'ya'], ['impRatio', 'Initial imperfection L / …', 'num', '', o => o.behavior === 'Fiber' && o.buckle === 'ya'],
        ['cbDiag', 'Coupling beam with diagonal bars (ACI 318 §18.10.7)', 'select', ['tidak', 'ya'], o => o.shape === 'RectRC' && o.behavior !== 'Truss'],
        ['cbAvd', 'Area of each diagonal group Avd', 'num', 'mm²', o => o.cbDiag === 'ya'], ['cbDy', 'Face to centroid of a diagonal group yd', 'num', 'mm (default 100)', o => o.cbDiag === 'ya'],
        ['cbRebar', 'Diagonal bar material', 'select', () => [''].concat(rebar()), o => o.cbDiag === 'ya'], ['cbOver', 'Spring yield / Vn', 'num', 'default 1.0 (use expected strength for assessment)', o => o.cbDiag === 'ya'],
        ['ebfLink', 'EBF shear link (this beam member is the link)', 'select', ['tidak', 'ya'], o => o.shape === 'ISteel' && o.behavior !== 'Truss'],
        ['linkRy', 'Ry of the link steel', 'num', 'default from the material or 1.0', o => o.ebfLink === 'ya'], ['linkB', 'Shear hardening ratio', 'num', 'default 0.03 (program default)', o => o.ebfLink === 'ya'],
        ['gusset', 'Gusset plates at the brace ends (out-of-plane spring)', 'select', ['tidak', 'ya'], o => o.behavior === 'Fiber' && o.buckle === 'ya'],
        ['gusTp', 'Gusset thickness tp', 'num', 'mm', o => o.gusset === 'ya'], ['gusLw', 'Connection length Lw (Whitmore)', 'num', 'mm', o => o.gusset === 'ya'],
        ['gusW', 'Connection width W', 'num', 'mm (0 = brace width)', o => o.gusset === 'ya'], ['gusLavg', 'Average free length of the gusset Lavg', 'num', 'mm', o => o.gusset === 'ya'],
        ['gusFy', 'Gusset Fy', 'num', 'MPa (0 = brace steel)', o => o.gusset === 'ya'],
        ['pz', 'Steel panel zone at beam ends (scissors, Krawinkler)', 'select', ['tidak', 'ya'], o => o.shape === 'ISteel'], ['tdp', 'Doubler plate thickness', 'num', 'mm', o => o.pz === 'ya'],
        ['fillMat', 'Concrete fill (CFT composite column)', 'select', () => [''].concat(M().materials.filter(x => x.type === 'Concrete').map(x => x.name)), o => o.shape === 'Box' || o.shape === 'Pipe'],
        ['fillConfK', 'Confinement factor of the fill (f′cc/f′c)', 'num', 'default 1.0 (circular tubes confine more)', o => (o.shape === 'Box' || o.shape === 'Pipe') && o.fillMat],
        ['encI', 'Encased steel profile (SRC composite)', 'select', () => [''].concat(M().frameSections.filter(x => x.shape === 'ISteel').map(x => x.name)), o => o.shape === 'RectRC'],
        ['compSlab', 'Composite beam with the concrete slab (shear studs)', 'select', ['tidak', 'ya'], o => o.shape === 'ISteel'],
        ['slabMat', 'Slab concrete', 'select', () => [''].concat(M().materials.filter(x => x.type === 'Concrete').map(x => x.name)), o => o.compSlab === 'ya'],
        ['compTc', 'Slab thickness above the deck tc', 'num', 'mm', o => o.compSlab === 'ya'], ['compHr', 'Deck rib height hr', 'num', 'mm (0 = solid slab)', o => o.compSlab === 'ya'],
        ['compBeff', 'Effective width beff', 'num', 'mm (0 = auto: min(L/4, spacing), AISC 360 §I3.1a)', o => o.compSlab === 'ya'], ['compSpacing', 'Beam spacing (for auto beff)', 'num', 'mm', o => o.compSlab === 'ya' && !(+o.compBeff > 0)],
        ['compN', 'Studs between zero and maximum moment', 'num', '0 = full composite', o => o.compSlab === 'ya'], ['compStudD', 'Stud diameter', 'num', 'mm (default 19)', o => o.compSlab === 'ya' && +o.compN > 0],
        ['compStudFu', 'Stud Fu', 'num', 'MPa (default 450)', o => o.compSlab === 'ya' && +o.compN > 0], ['compRgRp', 'Rg·Rp (AISC 360 §I8.2a)', 'num', '1.0 solid slab; lower for decks', o => o.compSlab === 'ya' && +o.compN > 0],
        ['compAsr', 'Slab rebar within beff (negative moment)', 'num', 'mm²', o => o.compSlab === 'ya'], ['compRebarMat', 'Slab rebar material', 'select', () => [''].concat(rebar()), o => o.compSlab === 'ya' && +o.compAsr > 0],
        ['compStiff', 'Stiffness used in the analysis', 'select', ['Ilb', 'Itr', 'Is'], o => o.compSlab === 'ya' && o.behavior !== 'Fiber'],
        ['semiRigid', 'Semi-rigid connection at the beam ends (M–θ spring)', 'select', ['tidak', 'ya'], o => ['ISteel', 'Box', 'Pipe'].includes(o.shape) && o.pz !== 'ya'],
        ['srModel', 'M–θ model', 'select', ['power', 'richard-abbott', 'points'], o => o.semiRigid === 'ya'],
        ['srK', 'Initial stiffness Rki', 'num', 'kNm/rad', o => o.semiRigid === 'ya' && o.srModel !== 'points'], ['srMu', 'Ultimate moment Mu (power) / reference M0 (Richard–Abbott)', 'num', 'kNm', o => o.semiRigid === 'ya' && o.srModel !== 'points'],
        ['srN', 'Shape parameter n', 'num', 'default 1.5', o => o.semiRigid === 'ya' && o.srModel !== 'points'], ['srKp', 'Plastic stiffness Rkp (Richard–Abbott)', 'num', 'kNm/rad', o => o.semiRigid === 'ya' && o.srModel === 'richard-abbott'],
        ['srPts', 'Three M–θ points: θ1 M1; θ2 M2; θ3 M3', 'text', null, o => o.semiRigid === 'ya' && o.srModel === 'points'],
        ['localBuckle', 'Local buckling of flanges / web (fiber)', 'select', ['tidak', 'ya'], o => o.behavior === 'Fiber' && ['ISteel', 'Box'].includes(o.shape)],
        ['lbRes', 'Residual stress after local buckling / peak', 'num', 'default 0.2 (program default)', o => o.localBuckle === 'ya'], ['lbDrop', 'Strain at the residual / onset strain', 'num', 'default 4 (program default)', o => o.localBuckle === 'ya'],
        ['fatigue', 'Low-cycle fatigue (steel)', 'select', ['tidak', 'ya'], o => o.behavior === 'Fiber' && ['ISteel', 'Box', 'Pipe'].includes(o.shape)],
        ['fatE0', 'ε0 (Uriz-Mahin 0.191)', 'num', '', o => o.fatigue === 'ya'], ['fatM', 'm (−0.458)', 'num', '', o => o.fatigue === 'ya'],
        ['elem', 'Fiber element formulation', 'select', ['force', 'disp'], o => o.behavior === 'Fiber'],
        ['integ', 'Integration', 'select', ['Lobatto', 'HingeRadau'], o => o.behavior === 'Fiber' && o.elem !== 'disp'],
        ['lp', 'Plastic hinge length Lp (0 = 0.5h)', 'num', 'mm', o => o.behavior === 'Fiber' && o.integ === 'HingeRadau' && o.elem !== 'disp'],
        ['hdr', 'Shear-critical column (shear spring in series at the top, Elwood & Moehle 2005)', 'hdr', null, o => o.shape === 'RectRC' && o.behavior !== 'Truss'],
        ['shearSpring', 'Shear spring at the column top', 'select', ['tidak', 'ya'], o => o.shape === 'RectRC' && o.behavior !== 'Truss'],
        ['shNu', 'Axial load ratio P/(Ag f′c) for Vc and the drift limit', 'num', 'default 0.2', o => o.shearSpring === 'ya'], ['shDeg', 'Extra drift from shear failure to the residual strength', 'num', 'default 0.02 (program default — calibrate)', o => o.shearSpring === 'ya'],
        ['shRes', 'Residual shear strength / Vn', 'num', 'default 0.2', o => o.shearSpring === 'ya'],
        ['hdr', 'Old RC joint (beam sections: joint shear spring at the beam ends, ASCE 41-17 §10.4.2.3)', 'hdr', null, o => o.shape === 'RectRC' && o.behavior !== 'Truss'],
        ['jointSpring', 'Joint shear spring at the beam ends (joints without hoops)', 'select', ['tidak', 'ya'], o => o.shape === 'RectRC' && o.behavior !== 'Truss'],
        ['jRho', 'Joint transverse reinforcement ratio ρ″ (0 = no hoops)', 'num', 'default 0; ≥ 0.003 uses the higher γ', o => o.jointSpring === 'ya'],
        ['jA', 'Joint shear angle from peak to strength loss a', 'num', 'rad, default 0.005 (program default — verify)', o => o.jointSpring === 'ya'],
        ['jB', 'Joint shear angle to residual b', 'num', 'rad, default 0.02 (program default — verify)', o => o.jointSpring === 'ya'],
        ['jC', 'Joint residual strength ratio c', 'num', 'default 0.2', o => o.jointSpring === 'ya'],
        ['hdr', 'Bond-slip at the column base (strain penetration, Zhao & Sritharan 2007)', 'hdr', null, o => ['RectRC', 'CircRC', 'PolyRC'].includes(o.shape) && o.behavior === 'Fiber'],
        ['bondSlip', 'Bond-slip spring at supported column ends (Bond_SP01)', 'select', ['tidak', 'ya'], o => ['RectRC', 'CircRC', 'PolyRC'].includes(o.shape) && o.behavior === 'Fiber'],
        ['bsB', 'Bond_SP01 hardening ratio b', 'num', 'default 0.4 (range 0.3–0.5)', o => o.bondSlip === 'ya'], ['bsR', 'Bond_SP01 pinching factor R', 'num', 'default 0.7 (range 0.5–1.0)', o => o.bondSlip === 'ya'],
        ['bsSu', 'Slip at fracture Su / Sy', 'num', 'default 35', o => o.bondSlip === 'ya'],
        ['hdr', 'Old-building details (ASCE 41-17 §10.3.5)', 'hdr', null, o => o.shape === 'RectRC' || o.shape === 'CircRC'],
        ['lapLen', 'Lap splice length of the longitudinal bars lb', 'num', 'mm, 0 = no splice (continuous bars)', o => o.shape === 'RectRC' || o.shape === 'CircRC'],
        ['barType', 'Longitudinal bars', 'select', ['deformed', 'plain'], o => o.shape === 'RectRC' || o.shape === 'CircRC'],
        ['hdr', 'Lumped plastic hinges (zeroLength at the ends of an elastic element)', 'hdr', null, o => o.behavior === 'Hinge'],
        ['hingeSrc', 'Hinge properties', 'select', o => rc(o) || o.shape === 'ISteel' ? ['Automatic IMK from this section', 'Choose a material'] : ['Choose a material'], o => o.behavior === 'Hinge'],
        ['hinNu', 'Axial load ratio ν = P/(Ag f′c) (beams 0)', 'num', '', o => o.behavior === 'Hinge' && rc(o) && (o.hingeSrc || 'Automatic IMK from this section') === 'Automatic IMK from this section'], ['hinL', 'Member length L (shear span L/2)', 'num', 'm', o => o.behavior === 'Hinge' && (rc(o) || o.shape === 'ISteel') && (o.hingeSrc || 'Automatic IMK from this section') === 'Automatic IMK from this section'],
        ['hinN', 'Stiffness factor n (spring = (n+1)·6EI/L)', 'num', '10', o => o.behavior === 'Hinge' && (rc(o) || o.shape === 'ISteel') && (o.hingeSrc || 'Automatic IMK from this section') === 'Automatic IMK from this section'], ['hinThu', 'Ultimate rotation θu', 'num', 'rad', o => o.behavior === 'Hinge' && (rc(o) || o.shape === 'ISteel') && (o.hingeSrc || 'Automatic IMK from this section') === 'Automatic IMK from this section'], ['hinAxis', 'Bending axis for M–φ', 'select', ['z', 'y'], o => o.behavior === 'Hinge' && rc(o) && (o.hingeSrc || 'Automatic IMK from this section') === 'Automatic IMK from this section'],
        ['hingeMat', 'Hinge material M3 (M–θ)', 'select', () => ['(choose)'].concat(M().materials.filter(m => m.type === 'Uniaxial' && !/^(Damper|Gap|Wrapper)/.test(OS.uniCat(M(), m))).map(m => m.name)), o => o.behavior === 'Hinge' && !((rc(o) || o.shape === 'ISteel') && (o.hingeSrc || 'Automatic IMK from this section') === 'Automatic IMK from this section')],
        ['hingeMat2', 'Hinge material M2 (blank = same)', 'select', () => [''].concat(M().materials.filter(m => m.type === 'Uniaxial' && !/^(Damper|Gap|Wrapper)/.test(OS.uniCat(M(), m))).map(m => m.name)), o => o.behavior === 'Hinge'],
        ['hingeEnds', 'Hinge location', 'select', ['both', 'i', 'j'], o => o.behavior === 'Hinge'],
        ['hinLb', 'Unbraced length Lb of the beam (Lignos & Krawinkler: Lb/ry)', 'num', 'm', o => o.behavior === 'Hinge' && o.shape === 'ISteel' && (o.hingeSrc || 'Automatic IMK from this section') === 'Automatic IMK from this section'],
        ['hdr', 'Beam-to-column moment connection (AISC 358-16; Design › Steel Moment Connections)', 'hdr', null, o => o.shape === 'ISteel'],
        ['conn', 'Prequalified connection', 'select', ['none', 'RBS', 'WUF-W'], o => o.shape === 'ISteel'],
        ['rbsA', 'RBS a / bf (0.5–0.75): column face to start of cut', 'num', '', o => o.shape === 'ISteel' && o.conn === 'RBS'],
        ['rbsB', 'RBS b / d (0.65–0.85): length of cut', 'num', '', o => o.shape === 'ISteel' && o.conn === 'RBS'],
        ['rbsC', 'RBS c / bf (0.1–0.25): depth of cut at the centre', 'num', '', o => o.shape === 'ISteel' && o.conn === 'RBS'],
        ['hdr', 'Hinge acceptance criteria (IO / LS / CP)', 'hdr', null, o => o.behavior !== 'Elastic'],
        ['acType', 'Criteria source', 'select', OS.Hinge.types, o => o.behavior !== 'Elastic'],
        ['acNr', "Axial ratio P/(Ag·f'c)", 'num', '', o => o.behavior !== 'Elastic' && (o.acType === 'RC-Column' || (o.acType || 'Auto') === 'Auto' && rc(o))],
        ['acRho', 'ρt of ties = Av/(bw·s)', 'num', '', o => o.behavior !== 'Elastic' && (o.acType === 'RC-Column' || (o.acType || 'Auto') === 'Auto' && rc(o))],
        ['acVr', 'Vy/Vcol0 (shear ratio)', 'num', '', o => o.behavior !== 'Elastic' && (o.acType === 'RC-Column' || (o.acType || 'Auto') === 'Auto' && rc(o))],
        ['acL', 'Span L for θy (steel beam)', 'num', 'm', o => o.behavior !== 'Elastic' && (o.acType === 'Steel-Beam' || (o.acType || 'Auto') === 'Auto' && ['ISteel', 'Box', 'Pipe'].includes(o.shape))],
        ['acIO', 'θp IO', 'num', 'rad', o => o.acType === 'User'], ['acLS', 'θp LS', 'num', 'rad', o => o.acType === 'User'], ['acCP', 'θp CP', 'num', 'rad', o => o.acType === 'User'], ['acA', 'a (point C)', 'num', 'rad', o => o.acType === 'User'], ['acB', 'b (point E)', 'num', 'rad', o => o.acType === 'User'],
        ['hdr', 'Dimensi', 'hdr'], ['b', 'Width b (local 3)', 'num', 'mm', shp('RectRC', 'Rect', 'Box')], ['h', 'Depth h (local 2)', 'num', 'mm', shp('RectRC', 'Rect')], ['D', 'Diameter D', 'num', 'mm', shp('CircRC', 'Circ', 'Pipe')],
        ['d', 'Depth d', 'num', 'mm', shp('ISteel', 'Box')], ['bf', 'Flange width bf', 'num', 'mm', shp('ISteel')], ['tf', 'Flange thickness tf', 'num', 'mm', shp('ISteel')], ['tw', 'Web thickness tw', 'num', 'mm', shp('ISteel')], ['t', 'Thickness t', 'num', 'mm', shp('Box', 'Pipe')],
        ['A', 'Area A', 'num', 'm²', shp('General')], ['I3', 'I33 (strong)', 'num', 'm⁴', shp('General')], ['I2', 'I22 (weak)', 'num', 'm⁴', shp('General')], ['J', 'Torsion J', 'num', 'm⁴', shp('General')],
        ['hdr', 'Reinforcement', 'hdr', null, rc], ['rebarMat', 'Rebar material', 'select', rebar, rc], ['cover', 'Clear cover', 'num', 'mm', rc], ['tie', 'Tie diameter', 'num', 'mm', rc], ['dia', 'Longitudinal bar diameter', 'num', 'mm', o => rc(o) && o.shape !== 'PolyRC'],
        ['nbB', 'Bars on b faces (top/bottom)', 'num', 'bh', shp('RectRC')], ['nbH', 'Bars on h faces (left/right)', 'num', 'bh', shp('RectRC')], ['nbars', 'Total bars', 'num', 'bh', shp('CircRC')],
        ['sTie', 'Tie / spiral spacing s', 'num', 'mm', rc], ['legsX', 'Tie legs crossing the b face (‖ h)', 'num', '', shp('RectRC')], ['legsY', 'Tie legs crossing the h face (‖ b)', 'num', '', shp('RectRC')],
        ['hdr', 'Concrete confinement (fiber)', 'hdr', null, o => rc(o) && o.behavior === 'Fiber'],
        ['confModel', 'Confinement model', 'select', o => o.shape === 'PolyRC' ? ['Factor K'] : OS.Mat.confModels, o => rc(o) && o.behavior === 'Fiber'],
        ['confK', 'Core confinement factor K', 'num', 'fcc/fc', o => rc(o) && o.behavior === 'Fiber' && (o.confModel || 'Factor K') === 'Factor K'],
        ['esu', 'Tie steel strain at max stress εsu (Mander εcu)', 'num', '', o => rc(o) && o.behavior === 'Fiber' && o.confModel === 'Mander (from ties)'],
        ['cc01Type', 'ConfinedConcrete01 hoop layout', 'select', ['auto', 'S1', 'S2', 'S3', 'S4a', 'S4b', 'S5', 'R', 'C'], o => rc(o) && o.behavior === 'Fiber' && o.confModel === 'ConfinedConcrete01'],
        ['frpT', 'FRP jacket total thickness tj', 'num', 'mm', o => rc(o) && o.confModel === 'FRP jacket'], ['frpE', 'FRP modulus Ej', 'num', 'MPa', o => rc(o) && o.confModel === 'FRP jacket'],
        ['frpEu', 'FRP rupture strain εju (coupon)', 'num', '', o => rc(o) && o.confModel === 'FRP jacket'], ['frpK', 'Hoop rupture strain / coupon εju (0.5–0.8)', 'num', 'circular', o => o.shape === 'CircRC' && o.confModel === 'FRP jacket'], ['frpRc', 'Corner radius rc', 'num', 'mm (ACI 440.2R)', o => o.shape === 'RectRC' && o.confModel === 'FRP jacket'],
        ['hdr', 'Stiffness modifiers (cracked)', 'hdr'], ['mod.A', 'Area A', 'num'], ['mod.I3', 'I33', 'num', 'SNI: columns 0.7, beams 0.35'], ['mod.I2', 'I22', 'num'], ['mod.J', 'Torsion J', 'num']],
      extra: (o, redraw) => {
        { const df = { pz: 'tidak', tdp: 0, buckle: 'tidak', nSub: 4, impRatio: 500, fatigue: 'tidak', fatE0: 0.191, fatM: -0.458, elem: 'force', integ: 'Lobatto', lp: 0, acType: 'Auto', acNr: 0.1, acRho: 0.005, acVr: 0.8, acL: 6, hingeEnds: 'both', conn: 'none', rbsA: 0.625, rbsB: 0.75, rbsC: 0.2, hinLb: 0, hingeMat: '(choose)', hingeMat2: '', hingeSrc: (o.hingeMat && o.hingeMat !== '(choose)' && !((OS.matByName(M(), o.hingeMat) || {}).autoFrom)) ? 'Choose a material' : 'Automatic IMK from this section', hinNu: OS.hingeDefaults(M(), o).nu, hinL: OS.hingeDefaults(M(), o).L, hinN: 10, hinThu: 0.2, hinAxis: 'z', confModel: 'Factor K', sTie: 100, legsX: 2, legsY: 2, esu: 0.09, cc01Type: 'auto', frpT: 1.0, frpE: 230000, frpEu: 0.015, frpK: 0.6, frpRc: 25 }; let ch = false; Object.entries(df).forEach(([k, v]) => { if (o[k] === undefined) { o[k] = v; ch = true; } }); if (ch) setTimeout(redraw, 0); }
        // automatic plastic hinge: the IMK material is created / updated from this section (M–φ + Haselton & Deierlein)
        let hingeBox = null;
        if (o.behavior === 'Hinge' && rc(o) && (o.hingeSrc || 'Automatic IMK from this section') === 'Automatic IMK from this section' && OS.SecTools && OS.SecTools.imk) {
          const r = OS.SecTools.imk(M(), o, { nu: +(o.hinNu ?? 0.1), sTie: +(o.sTie || 100), legsX: +(o.legsX || 2), L: +(o.hinL || 3.5), n: +(o.hinN || 10), thu: +(o.hinThu || 0.2), axis: o.hinAxis || 'z' });
          if (r.error) hingeBox = h('div', { class: 'note' }, 'Automatic hinge not computed: ' + r.error);
          else {
            const nm = 'IMK_' + o.name; let mt = M().materials.find(x => x.name === nm);
            if (!mt) { mt = { name: nm }; M().materials.push(mt); }
            Object.keys(mt).forEach(k => { if (k !== 'name') delete mt[k]; }); Object.assign(mt, r.mat, { autoFrom: o.name });
            o.hingeMat = nm; o.mod = Object.assign(o.mod || {}, { I3: r.mod, I2: r.mod });
            hingeBox = h('div', { class: 'okbox' }, `Plastic hinge ${nm} (IMKPeakOriented), updated from this section: My = ${r.bl.My.toFixed(1)} kNm, θy = ${(r.mat.Fy_pos / r.mat.Ke).toFixed(5)} rad, θp = ${r.hz.thp.toFixed(4)}, θpc = ${r.hz.thpc.toFixed(4)}, Mc/My = ${r.hz.McMy.toFixed(3)}, Ke = ${r.mat.Ke.toFixed(0)} kNm/rad; elastic member EI modifier = ${r.mod}. No need to define it in Materials — change ν, L or the reinforcement here and it is recomputed.`);
          }
        }
        if (o.behavior === 'Hinge' && o.shape === 'ISteel' && (o.hingeSrc || 'Automatic IMK from this section') === 'Automatic IMK from this section' && OS.SecTools && OS.SecTools.imkSteel) {
          const r = OS.SecTools.imkSteel(M(), o, { L: +(o.hinL || 6), Lb: +(o.hinLb || o.hinL || 6), n: +(o.hinN || 10), thu: +(o.hinThu || 0.2) });
          if (r.error) hingeBox = h('div', { class: 'note' }, 'Automatic hinge not computed: ' + r.error);
          else {
            const nm = 'IMK_' + o.name; let mt = M().materials.find(x => x.name === nm);
            if (!mt) { mt = { name: nm }; M().materials.push(mt); }
            Object.keys(mt).forEach(k => { if (k !== 'name') delete mt[k]; }); Object.assign(mt, r.mat, { autoFrom: o.name });
            o.hingeMat = nm; o.hingeM2 = false; o.mod = Object.assign(o.mod || {}, { I3: r.mod });
            const q = r.info;
            hingeBox = h('div', { class: 'okbox' }, `Steel beam hinge ${nm} (IMKPeakOriented, M3 only), Lignos & Krawinkler (2011) ${q.rbs ? 'RBS' : 'other-than-RBS'}: h/tw = ${q.htw.toFixed(1)}, bf/2tf = ${q.bft.toFixed(2)}, Lb/ry = ${q.lry.toFixed(0)}, L/d = ${q.Ld.toFixed(1)} (L = shear span = member length / 2), Fy,e = Ry·Fy = ${q.Fye.toFixed(0)} MPa → θp = ${q.thp.toFixed(4)}, θpc = ${q.thpc.toFixed(4)}, Λ = ${q.Lam.toFixed(2)}; ` +
              `Mpe = Ry·Fy·${q.rbs ? 'Z_RBS' : 'Zx'} = ${q.Mpe.toFixed(1)} kNm, My* = 1.1·Mpe = ${q.My.toFixed(1)} kNm, Mc/My = 1.1, residual 0.3·My (Lignos et al. 2019, ATC), θu = ${r.mat.du_pos}; Ke = (n+1)·6EI/L = ${r.mat.Ke.toFixed(0)} kNm/rad, I33 modifier (n+1)/n = ${r.mod}. Beam equations — not for columns.`);
          }
        }
        const cv = h('canvas', { class: 'prev', style: { height: '230px' } });
        const p = OS.secProps(o); const bars = OS.rebarLayout(o); const Ab = Math.PI * (o.dia || 0) ** 2 / 4;
        const rho = rc(o) ? (bars.length * Ab) / (p.A * 1e6) : 0;
        const tb = h('table', { class: 't', style: { marginTop: '6px' } });
        [['A', p.A.toExponential(4) + ' m²'], ['I33', p.I3.toExponential(4) + ' m⁴'], ['I22', p.I2.toExponential(4) + ' m⁴'], ['J', p.J.toExponential(4) + ' m⁴'], ...(rc(o) ? [['Bar count', bars.length + ' D' + o.dia], ['ρ', (rho * 100).toFixed(2) + ' %']] : [])].forEach(r => tb.append(h('tr', {}, h('td', {}, r[0]), h('td', {}, r[1]))));
        setTimeout(() => OS.drawSection(cv, o), 20);
        const note = o.behavior === 'Fiber' ? h('div', { class: 'note' }, 'Fiber: forceBeamColumn + Fiber section (confined core, cover, bars). Stiffness modifiers are not used for fiber sections.') : h('div', { class: 'okbox' }, 'Elastic: elasticBeamColumn with stiffness modifiers.');
        // ---- confinement summary (what the core / cover fibers get in OpenSees)
        let confBox = null;
        if (rc(o) && o.behavior === 'Fiber') {
          const cm = OS.matByName(M(), o.mat), sc = cm ? OS.Mat.sectionConcrete(M(), o, cm) : null, md = sc && sc.info;
          const nm = d_ => d_ ? (d_.pre ? d_.pre.type + ' (MPa, ×1000)' : d_.type) : '-';
          confBox = h('div', { class: 'note' }, md ? `Mander (1988) from the ties: ρs = ${(md.rhoS * 100).toFixed(2)} %, ke = ${md.ke.toFixed(2)}, fl′ = ${md.fl.toFixed(2)} MPa → f′cc = ${md.fcc.toFixed(1)} MPa (K = ${md.K.toFixed(2)}), εcu = ${md.ecu.toFixed(4)}. ` : '',
            `Core fibers: ${nm(sc && sc.core)} · cover fibers: ${nm(sc && sc.cover)}.`, o.confModel === 'FRP jacket' ? (' FRP jacket: FRPConfinedConcrete02 for the whole section (the cover is under the jacket); tie confinement is not added.' + (sc && sc.info && sc.info.aci ? ` ACI 440.2R-17: fl = ${sc.info.aci.fl.toFixed(2)} MPa, εfe = ${sc.info.aci.efe.toFixed(4)}, ka = ${sc.info.aci.ka.toFixed(2)} → f′cc = ${sc.info.aci.fcc.toFixed(1)} MPa, εccu = ${sc.info.aci.eccu.toFixed(4)}.` : ' Circular: -JacketC (ultimate point from the jacket, Teng et al. 2009).') + (sc && sc.info && sc.info.flRatio != null ? ` fl/f′c = ${sc.info.flRatio.toFixed(3)}` + (sc.info.flRatio < 0.08 ? ' < 0.08 — ⚠ below the ACI 440.2R-17 §12.1 minimum: the jacket should not be counted as confinement.' : ' ≥ 0.08 (ACI 440.2R-17 §12.1 OK).') : '')) : '');
        }
        // ---- component test: cyclic moment–curvature + P–M interaction (like eSEES TEST / TEST ROTATED)
        const d = (o.h || o.d || o.D || 400) / 1000;
        const tp = o._t = o._t || { P: o.testP || 0, axis: 'z', phi: o.testPhi || +(0.05 / d).toFixed(4), mode: 'full', n: 3 };
        const mc = h('canvas', { class: 'prev', style: { height: '260px' } }), pmc = h('canvas', { class: 'prev', style: { height: '260px' } }), rd = h('div', { class: 'small muted', style: { minHeight: '16px' } });
        const R = A().R, osc = R && R.tests && R.tests.sections && R.tests.sections[o.name];
        const P0 = (() => { const pm = OS.Mat.interaction(M(), o, 'z') || [[0, -1000]]; return Math.min(...pm.map(q => q[1])); })();
        const runMC = () => {
          o.testP = tp.P; o.testPhi = tp.phi;
          const r = OS.Mat.momentCurvature(M(), o, tp.P, tp.axis, tp.phi, tp.mode, tp.n);
          const series = [];
          if (r && !r.error) series.push({ x: r.x, y: r.y, color: '#d00000', name: 'JS preview (fiber)' });
          const oc = osc && osc.curves && osc.curves[tp.axis]; if (oc && Math.abs((osc.P || 0) - tp.P) < 1e-6) series.push({ x: oc.x, y: oc.y, color: '#111', dash: [5, 3], w: 1.4, name: 'OpenSees zeroLengthSection' });
          if (!series.length) { rd.textContent = r && r.error ? r.error : 'No data'; return; }
          OS.Plot(mc, series, { xl: 'curvature φ (1/m)', yl: (tp.axis === 'z' ? 'M33' : 'M22') + ' (kNm)', onHover: hh => { rd.textContent = hh ? `${hh.s}: φ = ${fmt(hh.x)} 1/m, M = ${fmt(hh.y)} kNm` : ''; } });
          if (r && !r.error) rd.textContent = `M max ${fmt(Math.max(...r.y))} · min ${fmt(Math.min(...r.y))} kNm · ${r.fibers} fibers` + (oc ? '' : ' · the black OpenSees curve appears after importing results (same P)');
        };
        const runPM = () => {
          const sz = OS.Mat.interaction(M(), o, 'z') || [], sy = OS.Mat.interaction(M(), o, 'y') || [];
          OS.Plot(pmc, [{ x: sz.map(q => q[0]), y: sz.map(q => q[1]), color: '#1663c7', name: 'M33' }, { x: sy.map(q => q[0]), y: sy.map(q => q[1]), color: '#2b8a3e', name: 'M22' }, { x: [0], y: [tp.P], color: '#d00000', pts: true, name: 'Test P' }], { xl: 'M (kNm)', yl: 'P (kN, compression −)' });
        };
        const pf = D.form(tp, [['P', 'Test axial load P', 'num', 'kN (compression −)'], ['axis', 'Axis', 'select', ['z', 'y']], ['phi', 'Max curvature', 'num', '1/m'], ['mode', 'Protocol', 'select', ['full', 'mono']], ['n', 'Cycles', 'num', '', x => x.mode === 'full']], () => { runMC(); runPM(); });
        const slider = h('input', { type: 'range', min: Math.round(P0 * 0.8), max: Math.round(-P0 * 0.2), step: 10, value: tp.P, style: { width: '100%' }, oninput: e => { tp.P = +e.target.value; pf.rerender(); runMC(); runPM(); } });
        const box = h('div', {}, h('h4', {}, 'Section (local 2 up, 3 to the right)'), cv, tb, note, confBox, hingeBox,
          h('div', { class: 'btns' }, btn('Section tools: Mander · bilinear M–φ · automatic IMK…', () => D.sectionTools(o), 'pri')));
        if (o.behavior !== 'Elastic') { // acceptance criteria preview (beam & column variants when Auto)
          const tbl = h('table', { class: 't', style: { fontSize: '11px', marginTop: '6px' } }, h('tr', {}, ...['Applied to', 'IO', 'LS', 'CP', 'a (C)', 'b (E)', 'Source'].map(t => h('th', {}, t))));
          [['Beam', 'Beam'], ['Column', 'Column']].forEach(([lb, kd]) => { const ac = OS.Hinge.criteria(o, M(), kd); if (ac) tbl.append(h('tr', {}, h('td', {}, lb), ...['IO', 'LS', 'CP', 'a', 'b'].map(k => h('td', {}, (+ac[k]).toFixed(4))), h('td', { class: 'small' }, ac.src))); });
          box.append(h('h4', {}, 'Plastic hinge acceptance criteria (plastic rotation, rad)'), tbl,
            h('div', { class: 'small muted' }, 'ASCE/SEI 41 defaults as a starting point; check them against the standard’s tables for your reinforcement, shear and detailing. Hinge states in the post-processor: B (yield) → IO → LS → CP → C (past a) → E (past b), with the usual performance-level colours.'),
            o.behavior === 'Hinge' ? h('div', { class: 'small muted' }, 'Lumped hinge: θp = zeroLength θ − M/K0 of the hinge material (kNm & rad). RC sections: the IMK material is generated from this section; other sections: choose a Uniaxial material.') :
            o.elem === 'disp' ? h('div', { class: 'small', style: { color: '#c92a2a' } }, 'dispBeamColumn has no plasticDeformation response, so hinge states are not computed. Use forceBeamColumn for hinges.') :
            h('div', { class: 'small muted' }, o.integ === 'HingeRadau' ? 'forceBeamColumn + HingeRadau: fibers only in the hinge regions Lp (two-point Gauss-Radau over 4Lp), elastic interior. θp from the plasticDeformation response.' : 'forceBeamColumn + Lobatto: distributed plasticity. θp from the plasticDeformation response (Scott 2007).'));
        }
        if (rc(o) || ['ISteel', 'Box', 'Pipe'].includes(o.shape)) {
          box.append(h('h4', {}, 'Component test: cyclic moment–curvature (TEST = z/strong axis, TEST ROTATED = y/weak axis)'), mc, rd, h('div', { class: 'small muted' }, `Test axial load: ${'drag the slider'} (P0 ≈ ${fmt(P0)} kN)`), slider, pf,
            h('div', { class: 'btns' }, btn('M–φ → Excel (with backbone)', () => OS.exportPlot(mc, o.name + '_moment_curvature', true))),
            h('h4', {}, 'P–M interaction diagram (εcu = 0.003, material envelope)'), pmc,
            h('div', { class: 'btns' }, btn('P–M → Excel', () => OS.exportPlot(pmc, o.name + '_PM_interaction', false))),
            h('div', { class: 'small muted' }, 'The red curve is computed in the browser with a JavaScript port of the OpenSees Steel02/Concrete02 and the same fibers as the analysis model. The runner recomputes it with real OpenSees (zeroLengthSection) at the same P and shows it as a black dashed line.'));
          setTimeout(() => { runMC(); runPM(); }, 40);
        }
        return box;
      },
    });
  };
  OS.drawSection = (cv, s) => {
    const dpr = G.devicePixelRatio || 1, W = cv.clientWidth || 300, H = cv.clientHeight || 220; cv.width = W * dpr; cv.height = H * dpr;
    const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H);
    const pg = s.shape === 'PolyRC' ? OS.polyGeom(s) : null;
    const dimH = pg ? 2 * Math.max(...pg.pts.map(p => Math.abs(p[0]))) : s.h || s.d || s.D || 400, dimB = pg ? 2 * Math.max(...pg.pts.map(p => Math.abs(p[1]))) : s.b || s.bf || s.D || 300; const sc = 0.8 * Math.min(W / dimB, H / dimH);
    const X = z => W / 2 + z * sc, Y = y => H / 2 - y * sc;
    c.fillStyle = '#c9d3df'; c.strokeStyle = '#43536a'; c.lineWidth = 1;
    if (pg) { c.beginPath(); pg.pts.forEach(([y, z], i) => i ? c.lineTo(X(z), Y(y)) : c.moveTo(X(z), Y(y))); c.closePath(); c.fill(); c.stroke();
      c.fillStyle = 'rgba(43,138,62,0.18)'; OS.polyFibers(s).filter(f => f.core).forEach(f => { c.fillRect(X(f.z * 1000) - 1, Y(f.y * 1000) - 1, 2, 2); });
      c.fillStyle = '#c92a2a'; OS.rebarBars(s).forEach(([y, z, Ab]) => { c.beginPath(); c.arc(X(z), Y(y), Math.max(2, Math.sqrt(Ab / Math.PI) * sc), 0, 7); c.fill(); }); }
    else if (s.shape === 'RectRC' || s.shape === 'Rect') {
      c.fillRect(X(-s.b / 2), Y(s.h / 2), s.b * sc, s.h * sc); c.strokeRect(X(-s.b / 2), Y(s.h / 2), s.b * sc, s.h * sc);
      if (s.shape === 'RectRC') { c.fillStyle = '#aebccd'; const cv_ = s.cover; c.fillRect(X(-s.b / 2 + cv_), Y(s.h / 2 - cv_), (s.b - 2 * cv_) * sc, (s.h - 2 * cv_) * sc); c.strokeStyle = '#2b8a3e'; c.strokeRect(X(-s.b / 2 + cv_ + s.tie / 2), Y(s.h / 2 - cv_ - s.tie / 2), (s.b - 2 * cv_ - s.tie) * sc, (s.h - 2 * cv_ - s.tie) * sc); }
    } else if (s.shape === 'CircRC' || s.shape === 'Circ' || s.shape === 'Pipe') {
      c.beginPath(); c.arc(X(0), Y(0), s.D / 2 * sc, 0, 7); c.fill(); c.stroke();
      if (s.shape === 'Pipe') { c.fillStyle = '#fbfcfe'; c.beginPath(); c.arc(X(0), Y(0), (s.D / 2 - s.t) * sc, 0, 7); c.fill(); c.stroke(); }
      if (s.shape === 'CircRC') { c.strokeStyle = '#2b8a3e'; c.beginPath(); c.arc(X(0), Y(0), (s.D / 2 - s.cover - s.tie / 2) * sc, 0, 7); c.stroke(); }
    } else if (s.shape === 'ISteel') {
      c.fillRect(X(-s.bf / 2), Y(s.d / 2), s.bf * sc, s.tf * sc); c.fillRect(X(-s.bf / 2), Y(-s.d / 2 + s.tf), s.bf * sc, s.tf * sc); c.fillRect(X(-s.tw / 2), Y(s.d / 2 - s.tf), s.tw * sc, (s.d - 2 * s.tf) * sc);
    } else if (s.shape === 'Box') { c.fillRect(X(-s.b / 2), Y(s.d / 2), s.b * sc, s.d * sc); c.fillStyle = '#fbfcfe'; c.fillRect(X(-s.b / 2 + s.t), Y(s.d / 2 - s.t), (s.b - 2 * s.t) * sc, (s.d - 2 * s.t) * sc); }
    if (!pg) { c.fillStyle = '#c92a2a'; OS.rebarLayout(s).forEach(([y, z]) => { c.beginPath(); c.arc(X(z), Y(y), Math.max(2, s.dia / 2 * sc), 0, 7); c.fill(); }); }
    c.strokeStyle = '#1663c7'; c.fillStyle = '#1663c7'; c.font = '11px sans-serif';
    c.beginPath(); c.moveTo(20, H - 20); c.lineTo(20, H - 55); c.moveTo(20, H - 20); c.lineTo(55, H - 20); c.stroke(); c.fillText('2', 16, H - 60); c.fillText('3', 60, H - 16);
  };

  // ---------- Define: shell sections ----------
  D.shellSections = (sel) => {
    const wall = o => o.kind === 'Wall';
    D.listEditor({
      title: 'Define Shell Sections (Slabs & Walls)', list: M().shellSections, kind: 'shellSec', sel, sub: o => `${o.kind} · ${o.model}`,
      make: () => ({ name: 'Slab150', kind: 'Slab', model: 'Shell', t: 150, mat: 'fc30', mod: 0.25 }),
      fields: [['name', 'Name', 'text'], ['kind', 'Type', 'select', ['Slab', 'Wall']], ['model', 'Modelling', 'select', o => wall(o) ? ['ShellElastic', 'ShellLayered', 'MVLEM', 'SFI-MVLEM', 'Infill'] : ['Shell', 'Membrane']],
        ['nf', 'Macro-fibers m', 'num', '', o => /MVLEM/.test(o.model)], ['nv', 'Vertical divisions per story (0 = auto, square mesh)', 'num', '', o => /MVLEM/.test(o.model)], ['rhoB', 'ρ boundary elements (ends)', 'num', '', o => /MVLEM/.test(o.model) || (o.model === 'ShellLayered' && o.kind === 'Wall')], ['bFrac', 'Boundary element width (× Lw, each end)', 'num', '', o => /MVLEM/.test(o.model) || (o.model === 'ShellLayered' && o.kind === 'Wall')], ['confK', 'Boundary element confinement factor K', 'num', '', o => /MVLEM/.test(o.model)],
        ['fm', "Masonry f'm (prism compression)", 'num', 'MPa', o => o.model === 'Infill'], ['masonry', 'Masonry unit (for Em)', 'select', ['Clay brick (Em = 550 f′m)', 'Concrete block (Em = 900 f′m)', 'Custom Em'], o => o.model === 'Infill'], ['Em', 'Em', 'num', 'MPa (auto from the unit type unless Custom)', o => o.model === 'Infill' && o.masonry === 'Custom Em'], ['em', 'εm at peak (0 = 2f′m/Em)', 'num', '', o => o.model === 'Infill'], ['eu', 'εu (crushing)', 'num', '', o => o.model === 'Infill'], ['vme', 'Expected bed-joint shear strength vme (0 = crushing only)', 'num', 'MPa', o => o.model === 'Infill'], ['openRatio', 'Opening area ratio (used when no Opening is drawn)', 'num', '0–0.5', o => o.model === 'Infill'], ['hRatio', 'Infill height ratio (1 = full; < 1 partial → short column)', 'num', '0.2–1', o => o.model === 'Infill'],
        ['dist', 'Load distribution', 'select', ['two', 'one'], o => o.model === 'Membrane'],
        ['ks', 'Winkler subgrade modulus ks (mat foundation)', 'num', 'kN/m³ (0 = none); springs at every mesh joint', o => o.kind === 'Slab' && o.model === 'Shell'],
        ['ksNoTension', 'Allow uplift (no-tension springs)', 'select', ['tidak', 'ya'], o => o.kind === 'Slab' && +o.ks > 0], ['ksHr', 'Horizontal / vertical spring ratio', 'num', 'default 0.5 (program default — from soil data)', o => o.kind === 'Slab' && +o.ks > 0],
        ['qa', 'Allowable soil pressure qa', 'num', 'kPa (for the soil pressure table)', o => o.kind === 'Slab' && +o.ks > 0],
        ['dMod', 'In-plane stiffness modifier (semi-rigid diaphragm)', 'num', 'default 1.0; used on floors set to Semi-rigid', o => o.model === 'Membrane'],
        ['shellEle', 'Shell element', 'select', ['ASDShellQ4', 'ShellDKGQ', 'ShellNLDKGQ', 'ShellMITC4'], o => o.model === 'ShellLayered'],
        ['ndModel', 'Concrete law (layers)', 'select', ['ASDConcrete3D', 'PlasticDamageConcretePlaneStress'], o => o.model === 'ShellLayered'],
        ['ndImplex', 'IMPL-EX integration (robust, needs small steps)', 'check', null, o => o.model === 'ShellLayered' && (o.ndModel || 'ASDConcrete3D') === 'ASDConcrete3D'],
        ['ndCrackPlanes', 'Crack-plane anisotropy (4 4 45°)', 'check', null, o => o.model === 'ShellLayered' && (o.ndModel || 'ASDConcrete3D') === 'ASDConcrete3D'],
        ['nCore', 'Concrete core layers', 'num', '', o => o.model === 'ShellLayered'],
        ['t', 'Thickness', 'num', 'mm'], ['mat', 'Material', 'select', () => M().materials.filter(m => m.type === 'Concrete').map(m => m.name)], ['mod', 'Stiffness modifier', 'num', 'slab 0.25, wall 0.7', o => o.model !== 'Infill' && o.model !== 'Membrane' && o.model !== 'ShellLayered'],
        ['rebarMat', 'Rebar material', 'select', () => M().materials.filter(m => m.type !== 'Concrete').map(m => m.name), o => o.model === 'ShellLayered' || /MVLEM/.test(o.model)], ['rhoV', 'ρ vertical (web)', 'num', '', o => o.model === 'ShellLayered' || /MVLEM/.test(o.model)], ['rhoH', 'ρ horizontal', 'num', '', o => o.model === 'ShellLayered' || o.model === 'SFI-MVLEM'], ['sfiNu', 'FSAM friction coefficient ν (shear across cracks)', 'num', '0 < ν < 1.5; default 0.1 (FSAM documentation example) — calibrate', o => o.model === 'SFI-MVLEM'], ['sfiAlfa', 'FSAM dowel-action coefficient αdow', 'num', '0 < αdow < 0.05; default 0.01 (FSAM documentation example)', o => o.model === 'SFI-MVLEM']],
      extra: (o) => h('div', { class: 'note' }, {
        Shell: 'Shell: ShellMITC4 + ElasticMembranePlateSection. The slab carries bending and is meshed automatically (mesh size: Analyze › Analysis Options).',
        Membrane: 'Membrane: the slab is not modelled with elements. Loads go to the edge beams along 45° yield lines: triangles on short sides, trapezoids on long sides, and the true shape for any polygon/opening ("two"). "one" sends loads to the two long sides (one-way slab). Edge beams are split into segments so the load shape is carried. See Display › Slab Load Distribution.',
        MVLEM: 'RC wall macro-model MVLEM_3D (Kolozvari et al.): one element per story panel, m vertical macro-fibers (concrete + steel, boundary elements at both ends with their own ρ and confinement), elastic shear spring G·Aw, center of rotation c = 0.4. Flexure and shear are uncoupled (use SFI when shear governs). The panel must be a vertical 4-point rectangle. Results: macro-fiber strains → crack/yield maps.',
        'SFI-MVLEM': 'RC wall with shear–flexure interaction: SFI_MVLEM_3D (Kolozvari, Kalbasi, Orakcal & Wallace 2021). Every macro-fiber is an RC panel (nDMaterial FSAM: ConcreteCM concrete, SteelMPF steel in both directions, ρ horizontal and ρ vertical / boundary), so axial–flexural and shear behaviour are coupled and the wall can yield or fail in shear, not only in flexure. Center of rotation c = 0.4. Slower and more demanding to converge than MVLEM_3D; use small steps. Results: vertical panel strains → crack/yield maps.',
        Infill: 'Masonry infill: replaced by two equivalent diagonal struts (Truss, compression only, Concrete01 with f′m, εm, εu). ASCE 41-17 Chapter 11 strut width a = 0.175(λ1·hcol)^−0.4·rinf, λ1 = [Em·t·sin2θ/(4·Ec·Ic·hinf)]^¼ with the clear panel dimensions and the column at the panel edge; openings reduce a by 1 − 2αw^0.54 + αw^1.14; vme > 0 caps the strut force at bed-joint sliding vme·Linf·t/cosθ; a height ratio < 1 ends the struts part-way up the columns (short column). Table: Show Tables › Model › Infill equivalent struts. The panel must be a vertical 4-point quad. Wall self-weight is not included: apply it as a line load on the beam. Post-processor damage levels: Slight (ε ≥ 0.5εm), Moderate (≥ εm, peak), Extensive (≥ (εm+εu)/2), Complete (≥ εu) — this program’s definition.',
        ShellElastic: 'Elastic wall: ShellMITC4 + ElasticMembranePlateSection with a stiffness modifier.',
        ShellLayered: 'Nonlinear RC wall / slab: LayeredShell = cover + PlateRebar layers (ρh 0°, ρv 90°) + concrete core layers. Recommended: ASDShellQ4 + ASDConcrete3D (plastic-damage, Petracca et al.; PlateFiber wrapper) — flexure–shear interaction, diagonal cracking and shear softening are captured (unlike MVLEM_3D, whose shear spring is elastic). Boundary zones (bFrac·Lw at each end of a wall panel) get ρB and confined concrete (confK). Mesh size: Analyze › Analysis Options. If a material is missing in your OpenSees build the runner falls back to an elastic shell (see the log).',
      }[o.model] || ''),
    });
  };

  // ---------- Define: links ----------
  D.links = (sel) => {
    D.listEditor({
      title: 'Define Link / Spring', list: M().links, kind: 'link', sel, sub: o => (o.kind && o.kind !== 'DOF') ? o.kind : o.dofs.filter(d => d.on).length + ' DOF',
      make: () => ({ name: 'Spring', dofs: [0, 1, 2, 3, 4, 5].map(k => ({ on: k < 3, type: 'Linear', k: 1e5, fy: 0, b: 0.01, gap: 0 })) }),
      fields: [['name', 'Name', 'text'], ['kind', 'Type', 'select', ['DOF', 'Elastomeric', 'FPS', 'Impact']],
        ['hdr', 'Elastomeric bearing (elastomericBearingPlasticity)', 'hdr', null, o => o.kind === 'Elastomeric'],
        ['kInit', 'Initial shear stiffness kInit', 'num', 'kN/m', o => o.kind === 'Elastomeric' || o.kind === 'FPS'], ['qd', 'Characteristic strength qd', 'num', 'kN', o => o.kind === 'Elastomeric'],
        ['alpha1', 'α1 (post-yield ratio)', 'num', '', o => o.kind === 'Elastomeric'], ['alpha2', 'α2 (nonlinear hardening)', 'num', '', o => o.kind === 'Elastomeric'], ['mu', 'μ (hardening exponent)', 'num', '', o => o.kind === 'Elastomeric'],
        ['hdr', 'Friction pendulum (singleFPBearing + Coulomb)', 'hdr', null, o => o.kind === 'FPS'],
        ['muF', 'Koefisien gesek μ', 'num', '', o => o.kind === 'FPS'], ['Reff', 'Effective radius Reff', 'num', 'm', o => o.kind === 'FPS'],
        ['kv', 'Axial (vertical) stiffness', 'num', 'kN/m', o => o.kind === 'Elastomeric' || o.kind === 'FPS'], ['kr', 'Rotational stiffness', 'num', 'kNm/rad', o => o.kind === 'Elastomeric' || o.kind === 'FPS'], ['kt', 'Torsional stiffness', 'num', 'kNm/rad', o => o.kind === 'Elastomeric' || o.kind === 'FPS'],
        ['hdr', 'Pounding / impact (ImpactMaterial, compression only)', 'hdr', null, o => o.kind === 'Impact'],
        ['K1', 'K1 initial stiffness', 'num', 'kN/m', o => o.kind === 'Impact'], ['K2', 'K2 secondary stiffness', 'num', 'kN/m', o => o.kind === 'Impact'], ['dy', 'δy yield (positive)', 'num', 'm', o => o.kind === 'Impact'], ['gap', 'Initial gap (positive)', 'num', 'm', o => o.kind === 'Impact'], ['dir', 'Direction (1/2/3)', 'select', ['1', '2', '3'], o => o.kind === 'Impact']],
      extra: (o, redraw) => {
        const dfl = { kind: 'DOF', kInit: 5000, qd: 100, alpha1: 0.1, alpha2: 0, mu: 2, muF: 0.05, Reff: 2.0, kv: 1e7, kr: 1e3, kt: 1e3, K1: 1e6, K2: 3e5, dy: 0.001, gap: 0.05, dir: '1' };
        let ch = false; Object.entries(dfl).forEach(([k, v]) => { if (o[k] === undefined) { o[k] = v; ch = true; } }); if (ch) setTimeout(redraw, 0);
        if (o.kind && o.kind !== 'DOF') return h('div', { class: 'note' }, {
          Elastomeric: 'elastomericBearingPlasticity: coupled bidirectional plastic shear (kInit, qd, α1, α2, μ); axial, torsion and rotation elastic. Local x = vertical (-orient 0 0 1 1 0 0). Use as a support spring (Assign › Spring) or a 2-joint link.',
          FPS: 'singleFPBearing + Coulomb friction model: friction strength μ·P and post-slip stiffness P/Reff, so gravity must be active (continue from a gravity case). Axial is compression only (ENT).',
          Impact: 'ImpactMaterial (Muthukumar): active only when the gap closes. δy and the gap are entered positive and passed negative to OpenSees as the material notes require. Place it as a 2-joint link between adjacent buildings; direction = link local axis (1 = along the link).' }[o.kind]);
        const umats = M().materials.filter(x => x.type === 'Uniaxial').map(x => x.name);
        const tb = h('table', { class: 't' }, h('tr', {}, ...['DOF', 'Active', 'Type', 'k (kN/m | kNm/rad)', 'Fy / gap force', 'b (hardening)', 'Gap (m)', 'Material', 'Soil spring: type · ult (kN) · y50/z50 (m) · Cd / suction'].map(t => h('th', {}, t))));
        const soil = (d) => { if (!/Simple1$/.test(d.type)) return ''; const opts = { PySimple1: ['1 soft clay (Matlock 1970)', '2 sand (API 1993)'], QzSimple1: ['1 clay (Reese & O\'Neill 1987)', '2 sand (Vijayvergiya 1977)'], TzSimple1: ['1 clay (Reese & O\'Neill 1987)', '2 sand (Mosher 1984)'] }[d.type];
          const st = h('select', { onchange: e => { d.soil = +e.target.value; } }, ...opts.map((t, i) => h('option', { value: i + 1 }, t))); st.value = d.soil || 1;
          const f = (key, ph) => h('input', { type: 'number', step: 'any', placeholder: ph, style: { width: '70px' }, value: d[key] ?? '', onchange: e => { d[key] = parseFloat(e.target.value) || 0; } });
          return h('span', {}, st, ' ', f('ult', 'ult kN'), ' ', f('y50', 'y50 m'), ' ', d.type === 'TzSimple1' ? '' : f('cd', d.type === 'PySimple1' ? 'Cd' : 'suction')); };
        ['U1 (X)', 'U2 (Y)', 'U3 (Z)', 'R1', 'R2', 'R3'].forEach((nm, k) => {
          const d = o.dofs[k];
          const ty = h('select', { onchange: e => { d.type = e.target.value; if (d.type === 'Material' && !d.mat) d.mat = umats[0]; redraw(); } }); ['Linear', 'Bilinear', 'ElasticPP', 'Gap', 'CompressionOnly', 'Material', 'PySimple1', 'QzSimple1', 'TzSimple1'].forEach(x => ty.append(h('option', { value: x }, x))); ty.value = d.type;
          const ms = h('select', { onchange: e => { d.mat = e.target.value; } }); umats.forEach(x => ms.append(h('option', { value: x }, x))); ms.value = d.mat || ''; ms.disabled = d.type !== 'Material';
          const n = (key) => h('input', { type: 'number', step: 'any', value: d[key], onchange: e => { d[key] = parseFloat(e.target.value) || 0; } });
          tb.append(h('tr', {}, h('td', {}, nm), h('td', {}, h('input', { type: 'checkbox', checked: d.on, onchange: e => { d.on = e.target.checked; } })), h('td', { class: 'l' }, ty), h('td', {}, n('k')), h('td', {}, n('fy')), h('td', {}, n('b')), h('td', {}, n('gap')), h('td', { class: 'l' }, ms), h('td', { class: 'l' }, soil(d))));
        });
        return h('div', {}, h('h4', {}, 'Properties per DOF (global axes for support springs; local axes for 2-joint links)'), tb,
          h('div', { class: 'note' }, 'Linear → Elastic · Bilinear → Steel01 (hysteretic isolator/damper) · ElasticPP → ElasticPP · Gap → ElasticPPGap (compression gap) · CompressionOnly → ENT (e.g. no-tension soil) · Material → a "Uniaxial" material from Define › Materials (e.g. Hysteretic with pinching) with its hysteresis test. · PySimple1 / QzSimple1 / TzSimple1 → soil springs (Boulanger et al. 1999): lateral p–y (pult, y50 = displacement at 50 % of pult, Cd = drag ratio), end bearing q–z (qult, z50, suction ratio 0–0.1; the joint moving down / towards the ground node loads the bearing side) and side friction t–z (tult, z50); the capacities come from the geotechnical design (per spring, i.e. already multiplied by the tributary length or area). Use as a support spring (Assign › Support Springs) or a 2-joint link (Draw › Link).'));
      },
    });
  };

  // ---------- SNI 1726:2019 spectrum from the mapped SS, S1 and the site class (Fa, Fv, SDS, SD1, KDS) ----------
  D.siteSpectrum = (fn, after) => {
    const st = Object.assign({ loc: '', SS: 0.8, S1: 0.35, cls: 'SD', risk: 'II', TL: fn && fn.TL || 6, toSeismic: true }, (fn && fn.site) || {});
    const out = h('div'), cv = h('canvas', { class: 'prev', style: { height: '220px' } });
    const calc = () => {
      const r = OS.siteSpectrum(st.cls, +st.SS, +st.S1, st.risk); out.innerHTML = '';
      if (r.siteSpecific) { out.append(h('div', { class: 'note', style: { color: '#c92a2a' } }, r.note)); return r; }
      const f = (v, d = 3) => (+v).toFixed(d), t = h('table', { class: 't' });
      [['Fa (Tabel 6)', f(r.Fa)], ['Fv (Tabel 7)', f(r.Fv)], ['SMS = Fa·SS (g)', f(r.SMS)], ['SM1 = Fv·S1 (g)', f(r.SM1)], ['SDS = ⅔·SMS (g)', f(r.SDS)], ['SD1 = ⅔·SM1 (g)', f(r.SD1)], ['T0 = 0.2·SD1/SDS (s)', f(r.T0)], ['Ts = SD1/SDS (s)', f(r.Ts)],
        ['Seismic design category (KDS)', `${r.KDS} (from SDS ${r.KDSs}, from SD1 ${r.KDS1}${+st.S1 >= 0.75 ? ', S1 ≥ 0.75 g' : ''}; risk category ${st.risk})`]].forEach(([k, v]) => t.append(h('tr', {}, h('td', { class: 'l' }, k), h('td', {}, v))));
      out.append(t); r.flags.forEach(x => out.append(h('div', { class: 'note', style: { color: '#c92a2a' } }, x)));
      const s = OS.sniSpectrum(r.SDS, r.SD1, +st.TL || 6); setTimeout(() => D.plot(cv, [{ x: s.T, y: s.Sa, name: 'SNI 1726:2019 design spectrum' }], { xl: 'Period T (s)', yl: 'Sa (g)' }), 20);
      return r;
    };
    const frm = D.form(st, [['loc', 'Location (note)', 'textE'], ['SS', 'SS — mapped MCER, 0.2 s (g)', 'num'], ['S1', 'S1 — mapped MCER, 1 s (g)', 'num'], ['cls', 'Site class', 'select', ['SA', 'SB', 'SC', 'SD', 'SE', 'SF']],
      ['risk', 'Risk category', 'select', ['I', 'II', 'III', 'IV']], ['TL', 'TL — long-period transition (s)', 'num'], ['toSeismic', 'Also set SDS, SD1 in Seismic Design Data', 'check']], () => calc());
    const apply = () => { const r = calc(); if (r.siteSpecific) return OS.say(r.note);
      if (fn) { Object.assign(fn, { SDS: +r.SDS.toFixed(4), SD1: +r.SD1.toFixed(4), TL: +st.TL || 6, site: Object.assign({}, st) }); const s = OS.sniSpectrum(fn.SDS, fn.SD1, fn.TL); fn.T = s.T; fn.Sa = s.Sa; }
      if (st.toSeismic) { const m = M(); m.settings = m.settings || {}; m.settings.seismic = Object.assign(m.settings.seismic || {}, { SDS: +r.SDS.toFixed(4), SD1: +r.SD1.toFixed(4), S1: +st.S1, site: st.cls, KDS: r.KDS }); }
      D.close(); A().toast(`SDS ${r.SDS.toFixed(3)} g · SD1 ${r.SD1.toFixed(3)} g · KDS ${r.KDS}`, 3500); if (after) setTimeout(() => (fn ? D.functions(fn.name) : null), 50); };
    D._commitOnX = false;
    D.open('SNI 1726:2019 spectrum from the site', h('div', {}, frm, out, cv,
      h('div', { class: 'note' }, 'SS and S1 are read from the official Indonesian hazard maps (the SS and S1 maps of SNI 1726:2019, or the Ministry of Public Works "Spektra Indonesia" web application) for the site coordinates. The maps are not included in this program: enter the two values here. Site class from the soil profile (N-SPT, vs30 or su over the top 30 m, Tabel 5). ' +
        'Fa and Fv by linear interpolation in SNI 1726:2019 Tabel 6 / Tabel 7 (the same values as ASCE 7-16 Tables 11.4-1/-2, Site Class E after Stewart & Seyhan 2013 — check them against your copy of the standard). SDS = ⅔·Fa·SS, SD1 = ⅔·Fv·S1. KDS from Tabel 8 / Tabel 9 (the more severe one), E / F when S1 ≥ 0.75 g. TL from the TL map of the standard.')),
      [btn('Cancel', () => D.cancel()), btn('Apply', apply, 'pri')], '640px');
    setTimeout(calc, 30);
  };
  // ---------- Define: functions ----------
  D.functions = (sel) => {
    D.listEditor({
      title: 'Define Functions — Response Spectrum & Time History', list: M().functions, kind: 'function', sel, sub: o => o.type === 'RS' ? 'Spectrum' : 'Time history',
      make: () => ({ name: 'GM-1', type: 'TH', dt: 0.01, units: 'g', values: [0, 0.05, -0.05, 0] }),
      fields: [['name', 'Name', 'text'], ['type', 'Type', 'select', ['RS', 'TH']],
        ['SDS', 'SDS', 'num', 'g', o => o.type === 'RS'], ['SD1', 'SD1', 'num', 'g', o => o.type === 'RS'], ['TL', 'TL', 'num', 's', o => o.type === 'RS'],
        ['dt', 'Record Δt', 'num', 's', o => o.type === 'TH'], ['units', 'Acceleration units', 'select', ['g', 'm/s2'], o => o.type === 'TH'], ['scaleNote', 'Scale note', 'ro', o => o.type === 'TH' ? (o.scaleNote || '-') : '', o => o.type === 'TH'], ['__n', 'Number of points', 'ro', o => (o.values || o.T || []).length]],
      extra: (o, redraw) => {
        const cv = h('canvas', { class: 'prev', style: { height: '210px' } });
        const box = h('div');
        if (o.type === 'RS') {
          if (!o.T) { const s = OS.sniSpectrum(o.SDS || 0.8, o.SD1 || 0.5, o.TL || 6); o.T = s.T; o.Sa = s.Sa; }
          box.append(h('div', { class: 'btns' }, btn('Generate SNI 1726:2019 spectrum', () => { const s = OS.sniSpectrum(o.SDS, o.SD1, o.TL); o.T = s.T; o.Sa = s.Sa; redraw(); }, 'pri'), btn('From site: SS, S1, site class…', () => D.siteSpectrum(o, redraw)),
            btn('Paste T, Sa table…', () => OS.ask({ title: 'Paste spectrum', text: 'Two columns per row: T (s) and Sa (g)', multi: true }, (t) => { if (!t) return; const rows = t.trim().split(/\n+/).map(r => r.trim().split(/[\s,;]+/).map(Number)).filter(r => r.length >= 2 && !isNaN(r[0])); o.T = rows.map(r => r[0]); o.Sa = rows.map(r => r[1]); redraw(); }))));
          setTimeout(() => D.plot(cv, [{ x: o.T, y: o.Sa, name: o.name }], { xl: 'Period T (s)', yl: 'Sa (g)' }), 20);
        } else {
          box.append(h('div', { class: 'btns' }, btn('Import records (multiple files)…', () => D.importGM(o, redraw), 'pri'),
            btn('Paste values…', () => OS.ask({ title: 'Paste record', text: 'Acceleration values, separated by spaces or new lines', multi: true }, (t) => { if (!t) return; o.values = t.trim().split(/[\s,;]+/).map(Number).filter(v => !isNaN(v)); redraw(); })),
            btn('Scale to PGA…', () => OS.ask({ title: 'Scale to PGA', text: 'Target PGA (same units as the record)', def: '0.4' }, (t) => { const p = parseFloat(t); if (!p) return; const mx = Math.max(...o.values.map(Math.abs)); o.values = o.values.map(v => +(v * p / mx).toFixed(6)); redraw(); }))));
          const tt = o.values.map((_, i) => i * o.dt), pga = Math.max(...o.values.map(Math.abs));
          box.append(h('div', { class: 'small muted' }, `Duration ${(o.values.length * o.dt).toFixed(2)} s · PGA ${pga.toFixed(4)} ${o.units}`));
          setTimeout(() => D.plot(cv, [{ x: tt, y: o.values, name: o.name }], { xl: 'time (s)', yl: 'a (' + o.units + ')' }), 20);
          // response spectrum of the record (5% damping) and scaling to a target RS function
          const cv2 = h('canvas', { class: 'prev', style: { height: '210px' } }), sc = o._sc = o._sc || { target: (M().functions.find(f => f.type === 'RS') || {}).name || '', T1: 1.0, lo: 0.2, hi: 1.5, rule: 'rata-rata', zeta: 0.05 };
          const info = h('div', { class: 'small muted' });
          const draw2 = () => {
            const T = Array.from({ length: 80 }, (_, k) => +(0.02 * Math.pow(6 / 0.02, k / 79)).toFixed(4));
            const ag = o.values.map(v => o.units === 'g' ? v : v / 9.80665), Sa = OS.respSpec(ag, o.dt, T, +sc.zeta || 0.05);
            const ser = [{ x: T, y: Sa, name: 'Record spectrum (ζ=' + sc.zeta + ')', color: '#1663c7' }];
            const tf = M().functions.find(f => f.name === sc.target && f.type === 'RS');
            if (tf && tf.T) {
              ser.push({ x: tf.T, y: tf.Sa, name: 'Target ' + tf.name, color: '#c92a2a', dash: [5, 3] });
              const Tl = sc.lo * sc.T1, Th = sc.hi * sc.T1, idx = T.map((t, k) => k).filter(k => T[k] >= Tl && T[k] <= Th);
              if (idx.length) { const rat = idx.map(k => OS.lerpXY(tf.T, tf.Sa, T[k]) / Math.max(Sa[k], 1e-9)); const f = sc.rule === 'rata-rata' ? idx.reduce((a, k) => a + OS.lerpXY(tf.T, tf.Sa, T[k]), 0) / idx.reduce((a, k) => a + Sa[k], 0) : Math.max(...rat);
                sc.factor = f; ser.push({ x: T, y: Sa.map(v => v * f), name: `Record × ${f.toFixed(3)}`, color: '#2b8a3e' }); info.textContent = `Range ${Tl.toFixed(2)}–${Th.toFixed(2)} s · scale factor ${f.toFixed(3)} (${sc.rule === 'rata-rata' ? 'record spectrum mean = target mean' : 'record spectrum not below the target'})`; }
            } else info.textContent = 'Choose a target RS function to compute the scale factor.';
            D.plot(cv2, ser, { xl: 'Period T (s)', yl: 'Sa (g)' });
          };
          const fs_ = D.form(sc, [['target', 'Target spectrum', 'select', () => [''].concat(M().functions.filter(f => f.type === 'RS').map(f => f.name))], ['T1', 'Fundamental period T', 'num', 's'], ['lo', 'Lower limit (×T)', 'num'], ['hi', 'Upper limit (×T)', 'num'], ['rule', 'Rule', 'select', ['rata-rata', 'tidak di bawah']], ['zeta', 'Damping ζ', 'num']], () => draw2());
          box.append(h('h4', {}, 'Record response spectrum & scaling to a target'), cv2, info, fs_, h('div', { class: 'btns' }, btn('Apply factor to the record', () => { if (!sc.factor) return; o.values = o.values.map(v => +(v * sc.factor).toPrecision(6)); o.scaleNote = `×${sc.factor.toFixed(3)} to ${sc.target} (${sc.lo}–${sc.hi}T, T=${sc.T1}s, ${sc.rule})`; redraw(); A().toast('Record scaled'); }, 'pri')),
            h('div', { class: 'small muted' }, 'Spectrum computed with Newmark average acceleration (exact for a linear SDOF). The 0.2T–1.5T range follows SNI 1726:2019 / ASCE 7-16 practice; check the official scaling rules (suite mean, maximum component) against the applicable clauses.'));
          setTimeout(draw2, 40);
        }
        return h('div', {}, cv, box);
      },
    });
  };
  OS.lerpXY = (X, Y, x) => { if (x <= X[0]) return Y[0]; for (let i = 1; i < X.length; i++) if (x <= X[i]) return Y[i - 1] + (Y[i] - Y[i - 1]) * (x - X[i - 1]) / (X[i] - X[i - 1]); return Y[Y.length - 1]; };
  // pseudo-acceleration spectrum (same units as ag) of a linear SDOF, Newmark average acceleration (unconditionally stable, exact for linear)
  OS.respSpec = (ag, dt, Ts, zeta = 0.05) => Ts.map(T => {
    const w = 2 * Math.PI / T, k = w * w, c = 2 * zeta * w; let sub = Math.max(1, Math.ceil(dt / (T / 20))); const h_ = dt / sub;
    const kh = k + 2 * c / h_ + 4 / (h_ * h_); let u = 0, v = 0, a = -ag[0], umax = 0;
    for (let i = 1; i < ag.length; i++) for (let s = 1; s <= sub; s++) {
      const p = -(ag[i - 1] + (ag[i] - ag[i - 1]) * s / sub);
      const ph = p + (4 / (h_ * h_) * u + 4 / h_ * v + a) + c * (2 / h_ * u + v);
      const un = ph / kh, vn = 2 / h_ * (un - u) - v, an = 4 / (h_ * h_) * (un - u) - 4 / h_ * v - a; u = un; v = vn; a = an; umax = Math.max(umax, Math.abs(u));
    }
    return k * umax;
  });
  OS.GM_UNITS = { g: 1, 'm/s2': 1 / 9.80665, 'cm/s2 (gal)': 0.01 / 9.80665, 'mm/s2': 0.001 / 9.80665, 'ft/s2': 0.3048 / 9.80665, 'in/s2': 0.0254 / 9.80665 };
  D.importGM = (o, redraw) => {
    const i = h('input', { type: 'file', multiple: true, accept: '.at2,.AT2,.txt,.csv,.dat,.acc,.th', style: { display: 'none' } });
    i.onchange = async () => {
      const files = [...i.files]; i.remove(); if (!files.length) return;
      const recs = await Promise.all(files.map(f => f.text().then(t => Object.assign(OS.parseGM(t), { fname: f.name }))));
      const opt = { units: recs[0].units || 'g', dt: recs[0].dt || 0.01, skip: 0, scale: 1 };
      const list = h('div', { class: 'small' }); const upd = () => { list.innerHTML = ''; recs.forEach(r => list.append(h('div', {}, `${r.fname}: ${r.values.length} points · dt ${r.dt || opt.dt} · PGA ${Math.max(...r.values.map(Math.abs)).toPrecision(4)} (raw)`))); };
      upd();
      const frm = D.form(opt, [['units', 'Units in file', 'select', Object.keys(OS.GM_UNITS)], ['dt', 'Δt (used if the file has none)', 'num', 's'], ['skip', 'Skip first n values', 'num'], ['scale', 'Additional scale factor', 'num']]);
      D.open('Import ground motions', h('div', {}, list, frm, h('div', { class: 'small muted' }, 'Formats: PEER NGA .AT2 (NPTS/DT read from the header), a single column, several values per line, or time–value pairs. Values are converted to g. The first file fills this function; the others become new functions.')),
        [btn('Cancel', () => D.functions(o.name)), btn('Import', () => {
          const fu = OS.GM_UNITS[opt.units] || 1;
          recs.forEach((r, k) => {
            const vals = r.values.slice(+opt.skip || 0).map(v => +(v * fu * (+opt.scale || 1)).toPrecision(6)), nm = r.fname.replace(/\.[^.]+$/, '');
            const tgt = k === 0 ? o : (() => { const f = { name: nm, type: 'TH' }; let n = nm, c = 1; while (M().functions.some(x => x.name === n)) n = nm + '_' + (++c); f.name = n; M().functions.push(f); return f; })();
            tgt.values = vals; tgt.dt = r.dt || +opt.dt; tgt.units = 'g'; tgt.source = r.fname;
            if (k === 0 && tgt.name.startsWith('GM-') && !M().functions.some(f => f.name === nm)) { D.rename('function', tgt.name, nm); tgt.name = nm; }
          });
          A().changed(); D.functions(o.name); A().toast(`${recs.length} records imported (in g)`);
        }, 'pri')], '560px');
    };
    document.body.append(i); i.click();
  };
  OS.parseGM = (txt) => {
    const lines = txt.split(/\r?\n/); let dt = null, start = 0, units = null;
    // PEER NGA .AT2: line 4 has NPTS= , DT=
    for (let i = 0; i < Math.min(lines.length, 8); i++) {
      const m = lines[i].match(/DT\s*=\s*([0-9.Ee+-]+)/i) || lines[i].match(/^\s*\d+\s+([0-9.]+)\s*SEC/i);
      if (m) { dt = parseFloat(m[1]); start = i + 1; if (/UNITS OF G/i.test(txt.slice(0, 400)) || /\bG\b/.test(lines[i - 1] || '')) units = 'g'; break; }
    }
    const values = [];
    lines.slice(start).forEach(l => { const parts = l.trim().split(/[\s,;]+/); if (parts.length === 2 && !dt) { /* time-value pairs */ const t = parseFloat(parts[0]), v = parseFloat(parts[1]); if (!isNaN(t) && !isNaN(v)) { values.push(v); values._t = (values._t || []); values._t.push(t); } return; } parts.forEach(p => { const v = parseFloat(p); if (!isNaN(v) && /^[-+0-9.]/.test(p)) values.push(v); }); });
    if (!dt && values._t && values._t.length > 1) dt = +(values._t[1] - values._t[0]).toFixed(6);
    if (/units of g/i.test(txt)) units = 'g';
    return { values: Array.from(values), dt, units };
  };

  // ---------- Define: patterns ----------
  // ---------- Define › Auto Seismic Loads: SNI 1726:2019 §7.8 equivalent lateral force on the Quake patterns ----------
  D.autoSeismic = () => {
    const m = M(); A().snapshot(); const quake = m.patterns.filter(p => p.type === 'Quake');
    if (!quake.length) return OS.say('Define a load pattern of type Quake first (Define › Load Patterns), e.g. EQX and EQY.');
    const sz = (m.settings || {}).seismic || {}, R = A().R, mc = R && Object.values(R.cases || {}).find(c => c.modes);
    const modalT = (dir) => { if (!mc) return 0; const k = dir === 'Y' ? 'Uy' : 'Ux'; const md = mc.modes.slice().sort((a, b) => (b[k] || 0) - (a[k] || 0))[0]; return md ? +md.T.toFixed(4) : 0; };
    quake.forEach(p => { if (p.dir == null) p.dir = /Y/i.test(p.name) ? 'Y' : 'X'; if (p.ecc == null) p.ecc = 0.05; });
    const tb = h('div'), prev = h('div', { style: { overflow: 'auto', maxHeight: '320px' } }), info = h('div', { class: 'small', style: { margin: '6px 0' } });
    const f = (v, d = 3) => v == null || !isFinite(v) ? '-' : (+v).toFixed(d);
    const preview = () => {
      prev.innerHTML = ''; info.textContent = ''; let a; try { a = OS.buildAnalysis(OS.clone(m)); } catch (e) { info.textContent = 'Model error: ' + e.message; return; }
      (a.autoSeismic || []).forEach(o => {
        prev.append(h('h4', {}, `${o.pat} — direction ${o.dir}, e = ${o.ecc >= 0 ? '+' : ''}${(o.ecc * 100).toFixed(0)} %`),
          h('div', { class: 'small' }, `W = ${f(o.W, 1)} kN · hn = ${f(o.hn, 2)} m · Ta = ${f(o.Ct, 4)}·hn^${o.x} = ${f(o.Ta)} s · Cu·Ta = ${f(o.CuTa)} s · T used = ${f(o.T)} s${o.Tin ? ` (input ${o.Tin} s)` : ' (Ta)'} · Cs = max(min(${f(o.Cs0, 4)}, ${f(o.CsMax, 4)}), ${f(o.CsMin, 4)}) = ${f(o.Cs, 4)} · V = ${f(o.V, 1)} kN · k = ${f(o.k, 3)}`));
        const t = h('table', { class: 't' }, h('tr', {}, ...['Story', 'h (m)', 'wx (kN)', 'Cvx', 'Fx (kN)', 'Ax', 'e (m)', 'Mz (kNm)', 'applied at'].map(x => h('th', {}, x))));
        o.rows.slice().reverse().forEach(r => t.append(h('tr', {}, ...[r.story, f(r.h, 2), f(r.w, 1), f(r.Cvx, 4), f(r.Fx, 2), f(r.Ax, 2), f(r.e, 3), f(r.Mz, 2), r.master ? 'diaphragm centre of mass' : 'floor nodes (by mass)'].map(v => h('td', {}, String(v))))));
        prev.append(t);
      });
      if (!(a.autoSeismic || []).length) info.textContent = 'Tick "Auto" for at least one pattern.';
      const wn = a.warnings.filter(w => /diaphragm — the accidental torsion/.test(w)); if (wn.length) info.textContent = wn.join(' ');
    };
    // §7.8.4.3 torsional amplification: Ax per story from the results of the static case of this pattern (or clear it)
    const caseOf = (p) => R && Object.keys(R.cases || {}).find(k => { const c = m.cases.find(q => q.name === k); return c && (c.loads || []).some(l => l.pat === p.name) && R.cases[k].disp; });
    const axBtn = (p) => p.Ax ? h('button', { class: 'btn', title: 'Ax in use: ' + Object.entries(p.Ax).map(([k, v]) => `${k} ${v}`).join(', '), onclick: () => { delete p.Ax; draw(); preview(); } }, 'Clear Ax')
      : caseOf(p) ? h('button', { class: 'btn', title: 'SNI 1726 §7.8.4.3: Ax = (δmax/1.2δavg)² from the results of ' + caseOf(p), onclick: () => { const ax = OS.torsionAx(R, R.cases[caseOf(p)], p.dir === 'Y' ? 1 : 0), o = {};
        ax.forEach(q => { if (q.Ax > 1.0005) o[q.story] = +q.Ax.toFixed(3); }); if (Object.keys(o).length) p.Ax = o; else OS.say('No story needs amplification (δmax/δavg ≤ 1.2 everywhere).'); draw(); preview(); } }, 'Apply Ax') : '';
    const draw = () => {
      tb.innerHTML = ''; const t = h('table', { class: 't' }, h('tr', {}, ...['Pattern', 'Auto (§7.8)', 'Direction', 'Eccentricity (+/−, ratio)', 'T input (s, 0 = Ta)', '', 'S1 (g)', 'TL (s)'].map(x => h('th', {}, x))));
      quake.forEach(p => {
        const num = (k, step) => h('input', { type: 'number', step: step || 'any', value: p[k] ?? '', style: { width: '80px' }, onchange: e => { p[k] = e.target.value === '' ? undefined : parseFloat(e.target.value); preview(); } });
        const dsel = h('select', { onchange: e => { p.dir = e.target.value; preview(); } }, h('option', { value: 'X' }, 'X'), h('option', { value: 'Y' }, 'Y')); dsel.value = p.dir;
        t.append(h('tr', {}, h('td', { class: 'l' }, p.name), h('td', {}, h('input', { type: 'checkbox', checked: !!p.auto, onchange: e => { p.auto = e.target.checked ? 'SNI 1726 §7.8' : undefined; preview(); } })), h('td', {}, dsel), h('td', {}, num('ecc', 0.01)), h('td', {}, num('T')),
          h('td', {}, mc ? h('button', { class: 'btn', onclick: () => { p.T = modalT(p.dir); draw(); preview(); } }, 'T from modal') : '', ' ', axBtn(p)), h('td', {}, num('S1')), h('td', {}, num('TL'))));
      });
      tb.append(t);
    };
    draw(); setTimeout(preview, 30);
    D.open('Auto Seismic Loads — SNI 1726:2019 §7.8 equivalent lateral force', h('div', {}, h('div', { class: 'small' }, `From Seismic Design Data: system ${sz.system || '(not set: Ct = 0.0488, x = 0.75)'}, SDS ${sz.SDS ?? 0.8}, SD1 ${sz.SD1 ?? 0.5}, R ${sz.R ?? 8}, Ie ${sz.Ie ?? 1}. Seismic weight W from the Mass Source.`), tb, info, prev,
      h('div', { class: 'note' }, 'SNI 1726:2019 §7.8 (identical to ASCE 7-16 §12.8): Ta = Ct·hn^x (Table 18); the period used is the input T (e.g. the modal period of the direction) but not more than Cu·Ta (Table 17), or Ta when none is given. Cs = SDS/(R/Ie), not more than SD1/(T·R/Ie) (T·T and TL beyond TL), not less than 0.044·SDS·Ie ≥ 0.01, and 0.5·S1/(R/Ie) when S1 ≥ 0.6 g. Fx = Cvx·V, Cvx = wx·hx^k/Σwi·hi^k, k = 1 for T ≤ 0.5 s, 2 for T ≥ 2.5 s, linear between (§7.8.3). Each floor force acts at the centre of mass of the rigid diaphragm with the accidental torsion Mz = Fx·e, e = eccentricity × plan size normal to the load (§7.8.4.2, 5 %); e > 0 moves the load to +Y (direction X) or +X (direction Y). Use two patterns per direction (+e and −e) for the envelope. The loads are generated at analysis time, so they follow the model. Wind is not covered.')),
      [btn('Cancel', () => D.cancel()), btn('OK', () => { const made = []; quake.filter(p => p.auto && !m.cases.some(c => (c.loads || []).some(l => l.pat === p.name))).forEach(p => { let n = p.name; while (m.cases.some(c => c.name === n)) n += '_'; m.cases.push({ name: n, type: 'LinearStatic', loads: [{ pat: p.name, sf: 1 }] }); made.push(n); }); D.close(); if (made.length) A().toast('Linear static load case(s) added: ' + made.join(', '), 3500); }, 'pri')], 'min(1000px,96vw)');
  };
  D.patterns = () => {
    const m = M(); A().snapshot();
    const tb = h('table', { class: 't' });
    const draw = () => {
      tb.innerHTML = ''; tb.append(h('tr', {}, ...['Name', 'Type', 'Self-weight multiplier', 'Load count', ''].map(t => h('th', {}, t))));
      m.patterns.forEach(p => {
        const ty = h('select', { onchange: e => { p.type = e.target.value; } }); ['Dead', 'SuperDead', 'Live', 'RoofLive', 'Wind', 'Quake', 'Other'].forEach(x => ty.append(h('option', { value: x }, x))); ty.value = p.type;
        tb.append(h('tr', {}, h('td', { class: 'l' }, h('input', { value: p.name, onchange: e => { const o = p.name, n = e.target.value.trim(); if (!n || m.patterns.some(q => q !== p && q.name === n)) { e.target.value = o; return; } p.name = n; D.rename('pattern', o, n); } })),
          h('td', { class: 'l' }, ty), h('td', {}, h('input', { type: 'number', step: 'any', value: p.sw, onchange: e => { p.sw = parseFloat(e.target.value) || 0; } })), h('td', {}, D.usage('pattern', p.name) || '0'),
          h('td', {}, h('a', { href: '#', onclick: e => { e.preventDefault(); const go = () => { m.patterns.splice(m.patterns.indexOf(p), 1); ['nodal', 'frame', 'area'].forEach(k => { m.loads[k] = m.loads[k].filter(l => l.pat !== p.name); }); draw(); }; if (D.usage('pattern', p.name)) OS.confirm2('Pattern is in use. Delete it with its loads?', go); else go(); } }, 'delete'))));
      });
    };
    draw();
    D.open('Define Load Pattern', h('div', {}, tb, h('div', { class: 'btns' }, btn('Add Pattern', () => { // unique name; a linear static load case with the same name is created too
        let k = m.patterns.length + 1, n = 'LP' + k; while (m.patterns.some(p => p.name === n) || m.cases.some(c => c.name === n)) n = 'LP' + (++k);
        m.patterns.push({ name: n, type: 'Other', sw: 0 }); m.cases.push({ name: n, type: 'LinearStatic', loads: [{ pat: n, sf: 1 }] }); draw(); A().toast(`Pattern ${n} added (+ load case ${n})`); })),
      h('div', { class: 'note' }, 'Self-weight is computed from the material (γ × volume) for patterns with a multiplier > 0. Usually only "Dead" = 1.')), null, '760px');
  };

  // ---------- Define: cases ----------
  D.cases = (sel) => {
    const m = M(); const pats = () => m.patterns.map(p => p.name), funcs = (t) => m.functions.filter(f => f.type === t).map(f => f.name);
    const statics = () => ['', ...m.cases.filter(c => c.type === 'LinearStatic' || c.type === 'NonlinearStatic').map(c => c.name)];
    const T = (...t) => o => t.includes(o.type);
    m.cases.forEach(c => { if (c.run === undefined || c.run === true) c.run = 'ya'; if (c.run === false) c.run = 'tidak'; });
    D.listEditor({
      title: 'Define Load Case', list: m.cases, kind: 'case', sel, sub: o => o.type + (o.run === false ? ' · off' : ''),
      make: () => ({ name: 'CASE', type: 'LinearStatic', loads: [{ pat: pats()[0], sf: 1 }], run: 'ya' }),
      fields: [['name', 'Name', 'text'], ['type', 'Analysis type', 'select', ['LinearStatic', 'NonlinearStatic', 'Modal', 'ResponseSpectrum', 'Pushover', 'TimeHistory', 'IDA', 'ColumnRemoval']],
        ['prev', 'Continue from state (gravity)', 'select', statics, T('NonlinearStatic', 'Pushover', 'TimeHistory', 'Modal', 'IDA')],
        ['steps', 'Number of steps', 'num', '', T('NonlinearStatic', 'Pushover', 'TimeHistory')], ['nModes', 'Number of modes', 'num', '', T('Modal', 'ResponseSpectrum')],
        ['func', 'Function', 'select', o => funcs(o.type === 'ResponseSpectrum' ? 'RS' : 'TH'), T('ResponseSpectrum', 'TimeHistory')],
        ['dir', 'Direction', 'select', o => o.type === 'Pushover' ? (o.ctrlNode ? ['X', 'Y', 'Z'] : ['X', 'Y']) : ['X', 'Y', 'Z'], T('ResponseSpectrum', 'Pushover', 'TimeHistory', 'IDA')],
        ['scale', 'Scale factor', 'num', 'e.g. Ie/R for a spectrum', T('ResponseSpectrum', 'TimeHistory')], ['method', 'Modal combination', 'select', ['CQC', 'SRSS'], T('ResponseSpectrum')],
        ['damping', 'Damping ratio ζ', 'num', '', T('ResponseSpectrum', 'TimeHistory')], ['dt', 'Analysis Δt', 'num', 's', T('TimeHistory')],
        ['dampType', 'Damping model', 'select', ['Rayleigh', 'Modal', 'Mass-proportional', 'Stiffness-proportional'], T('TimeHistory', 'IDA')],
        ['dampK', 'Stiffness in the damping matrix', 'select', ['committed', 'initial', 'tangent'], o => ['TimeHistory', 'IDA'].includes(o.type) && (o.dampType || 'Rayleigh') !== 'Modal' && o.dampType !== 'Mass-proportional'],
        ['dampModeI', 'Rayleigh anchored at mode i', 'num', '1', o => ['TimeHistory', 'IDA'].includes(o.type) && (o.dampType || 'Rayleigh') === 'Rayleigh' && !(+o.dampT1 > 0)],
        ['dampModeJ', '… and mode j', 'num', 'blank = at 0.2·T1 (5 ω1)', o => ['TimeHistory', 'IDA'].includes(o.type) && (o.dampType || 'Rayleigh') === 'Rayleigh' && !(+o.dampT1 > 0)],
        ['dampT1', 'or periods Ti', 'num', 's (blank = modes)', o => ['TimeHistory', 'IDA'].includes(o.type) && (o.dampType || 'Rayleigh') !== 'Modal'], ['dampT2', 'Tj', 'num', 's', o => ['TimeHistory', 'IDA'].includes(o.type) && (o.dampType || 'Rayleigh') === 'Rayleigh'],
        ['dampModes', 'Modes with damping (modal)', 'num', 'number of modes, e.g. 12', o => ['TimeHistory', 'IDA'].includes(o.type) && o.dampType === 'Modal'],
        ['pattern', 'Lateral load pattern', 'select', ['Modal', 'Triangular', 'Uniform', 'Control node'], T('Pushover')], ['target', 'Target roof displacement', 'num', '< 0.2 = drift ratio; ≥ 0.2 = meter', T('Pushover')],
        ['protocol', 'Loading protocol', 'select', () => OS.Lab ? OS.Lab.PROTOCOLS : ['mono', 'cyclic'], T('Pushover')], ['punit', 'Protocol unit', 'select', ['drift%', 'drift', 'mm', 'm'], o => o.type === 'Pushover' && ['table', 'history'].includes(o.protocol)],
        ['d0', 'First drift ratio', 'num', o => o.protocol === 'FEMA 461' ? 'drift (default 0.0015)' : 'drift (default 0.002)', o => o.type === 'Pushover' && ['ACI 374.1', 'FEMA 461'].includes(o.protocol)], ['pfac', 'Factor between levels', 'num', '1.25–1.5', o => o.type === 'Pushover' && o.protocol === 'ACI 374.1'],
        ['ctrlNode', 'Control joint (blank = top master)', 'textE', null, T('Pushover')], ['amps', 'Cyclic amplitudes (× target)', 'text', null, o => o.type === 'Pushover' && o.protocol === 'cyclic'], ['cycles', 'Cycles per amplitude', 'num', '', o => o.type === 'Pushover' && o.protocol === 'cyclic'],
        ['hdr', 'Additional ground-motion components (bidirectional / vertical)', 'hdr', null, T('TimeHistory')],
        ['func2', '2nd record', 'select', () => [''].concat(funcs('TH')), T('TimeHistory')], ['dir2', '2nd direction', 'select', ['Y', 'X', 'Z'], o => o.type === 'TimeHistory' && o.func2], ['scale2', '2nd scale', 'num', '', o => o.type === 'TimeHistory' && o.func2],
        ['func3', '3rd record', 'select', () => [''].concat(funcs('TH')), o => o.type === 'TimeHistory' && o.func2], ['dir3', '3rd direction', 'select', ['Z', 'X', 'Y'], o => o.type === 'TimeHistory' && o.func3], ['scale3', '3rd scale', 'num', '', o => o.type === 'TimeHistory' && o.func3],
        ['tail', 'Free vibration after the record (residual drift)', 'num', 's', T('TimeHistory')],
        ['hdr', 'IDA — Incremental Dynamic Analysis', 'hdr', null, T('IDA')],
        ['records', 'Records (names, comma-separated)', 'text', null, T('IDA')], ['im', 'Intensity measure', 'select', ['Sa', 'PGA'], T('IDA')], ['levels', 'IM levels (g)', 'text', null, T('IDA')],
        ['T1', 'T1 for Sa(T1) (0 = from eigen)', 'num', 's', T('IDA')], ['damping', 'Damping ratio ζ', 'num', '', T('IDA')], ['collapseDrift', 'Collapse limit: max drift', 'num', '', T('IDA')],
        ['parallel', 'Parallel processes (local app)', 'num', '', T('IDA')],
        ['hdr', 'Progressive collapse — column removal (GSA 2016 / UFC 4-023-03 alternate path, nonlinear dynamic)', 'hdr', null, T('ColumnRemoval')],
        ['removeCols', 'Columns to remove (object ids, comma-separated)', 'text', null, T('ColumnRemoval')],
        ['tr', 'Removal time tr', 'num', 's (≤ 1/10 of the vertical period; default 0.02)', T('ColumnRemoval')], ['duration', 'Analysis duration after removal', 'num', 's (default 2)', T('ColumnRemoval')],
        ['dt', 'Analysis Δt', 'num', 's (default 0.005)', T('ColumnRemoval')], ['damping', 'Damping ratio ζ', 'num', '', T('ColumnRemoval')],
        ['staged', 'Staged construction by story (linear)', 'select', ['tidak', 'ya'], T('LinearStatic')],
        ['stagedPD', 'Staged: P-Δ check of the partly built structure (notional loads)', 'select', ['tidak', 'ya'], o => o.type === 'LinearStatic' && o.staged === 'ya'], ['stagedAlpha', 'Notional load ratio Ni / Yi', 'num', '(AISC 360-16 C2.2b: 0.002 — verify)', o => o.type === 'LinearStatic' && o.stagedPD === 'ya'],
        ['run', 'Run this case', 'select', ['ya', 'tidak']]],
      extra: (o, redraw) => {
        if (o.run === undefined || o.run === true) o.run = 'ya'; if (o.run === false) o.run = 'tidak';
        const defaults = { NonlinearStatic: { steps: 10, loads: o.loads || [{ pat: 'Dead', sf: 1 }] }, Modal: { nModes: 12 }, ResponseSpectrum: { func: funcs('RS')[0], dir: 'X', scale: 1, nModes: 12, method: 'CQC', damping: 0.05 }, Pushover: { prev: statics()[1] || '', dir: 'X', pattern: 'Modal', target: 0.02, steps: 200, protocol: 'mono', amps: '0.25 0.5 0.75 1.0', cycles: 2 },
          ColumnRemoval: { tr: 0.02, duration: 2, dt: 0.005, damping: 0.05, removeCols: '' },
          IDA: { prev: statics()[1] || '', dir: 'X', records: funcs('TH').join(', '), im: 'Sa', levels: '0.1 0.2 0.3 0.5 0.75 1.0 1.25 1.5', T1: 0, damping: 0.05, collapseDrift: 0.1, parallel: Math.max(1, Math.min(8, ((OS.Local && OS.Local.info && OS.Local.info.cpu) || 4) - 1)) }, TimeHistory: { prev: statics()[1] || '', func: funcs('TH')[0], dir: 'X', scale: 1, dt: 0.01, steps: 1000, damping: 0.05 }, LinearStatic: { loads: o.loads || [{ pat: 'Dead', sf: 1 }] } };
        let changed = false; Object.entries(defaults[o.type] || {}).forEach(([k, v]) => { if (o[k] === undefined) { o[k] = v; changed = true; } });
        if (o.type === 'TimeHistory' && o.func && changed) { const f = m.functions.find(x => x.name === o.func); if (f) { o.dt = f.dt; o.steps = f.values.length; } }
        if (changed) setTimeout(redraw, 0);
        const box = h('div');
        if (o.type === 'ColumnRemoval') { if (!o.loads) { const pt = {}; m.patterns.forEach(p => { pt[p.name] = p.type; }); o.loads = m.patterns.filter(p => ['Dead', 'SuperDead', 'Live', 'ReduceLive'].includes(p.type)).map(p => ({ pat: p.name, sf: /Live/.test(p.type) ? 0.5 : 1.2 })); setTimeout(redraw, 0); }
          const sel = [...(OS.App.sel || [])].filter(id => m.frames.some(f => f.id === id && f.kind === 'Column'));
          box.append(h('div', { class: 'btns' }, btn(`Use the selected column(s) (${sel.length})`, () => { if (!sel.length) return OS.say('Select one or more columns first.'); o.removeCols = sel.join(', '); redraw(); }))); }
        if (o.type === 'LinearStatic' || o.type === 'NonlinearStatic' || o.type === 'ColumnRemoval') {
          const tb = h('table', { class: 't' }, h('tr', {}, h('th', {}, 'Load pattern'), h('th', {}, 'Factor'), h('th', {}, '')));
          (o.loads || []).forEach((l, k) => { const s = h('select', { onchange: e => { l.pat = e.target.value; } }); pats().forEach(p => s.append(h('option', { value: p }, p))); s.value = l.pat; tb.append(h('tr', {}, h('td', { class: 'l' }, s), h('td', {}, h('input', { type: 'number', step: 'any', value: l.sf, onchange: e => { l.sf = parseFloat(e.target.value) || 0; } })), h('td', {}, h('a', { href: '#', onclick: e => { e.preventDefault(); o.loads.splice(k, 1); redraw(); } }, 'delete')))); });
          box.append(h('h4', {}, 'Applied loads'), tb, h('div', { class: 'btns' }, btn('+ Add load', () => { o.loads = o.loads || []; o.loads.push({ pat: pats()[0], sf: 1 }); redraw(); })));
        }
        const info = { ColumnRemoval: 'Alternate-path check: the gravity loads above (GSA 2016 / UFC 4-023-03 nonlinear dynamic: 1.2D + 0.5L, dynamic factor 1.0) act on the intact structure, then the columns are removed suddenly (their end forces drop to zero in tr) and the structure vibrates freely. Check the vertical displacement at the removed column and the hinge levels (Show Tables › Progressive collapse).', LinearStatic: 'Linear static analysis (1 step). Can be combined in Load Combinations.', NonlinearStatic: 'Incremental nonlinear static (Newton + fallback algorithms). Used as the initial gravity state for pushover/NLTHA.', Modal: 'Eigen: periods, mode shapes and mass participation ratios (from the mass source).', ResponseSpectrum: 'Response spectrum: equivalent forces per mode (m·φ·Γ·Sa), combined by CQC/SRSS. Results are a ± envelope.', Pushover: 'Pushover with DisplacementControl at the roof (top diaphragm master), after the gravity state.', TimeHistory: 'NLTHA: UniformExcitation, Newmark (γ = 0.5, β = 0.25), Rayleigh damping from modes 1–2, after the gravity state.' }[o.type];
        if (o.type === 'Pushover' && OS.Lab) box.append(OS.Lab.caseExtra(o, redraw));
        box.append(h('div', { class: 'okbox' }, info));
        return box;
      },
    });
  };

  // ---------- Define: combos ----------
  D.combos = (sel) => {
    const m = M(); const opts = (o) => [...m.cases.filter(c => ['LinearStatic', 'NonlinearStatic', 'ResponseSpectrum'].includes(c.type)).map(c => c.name), ...m.combos.filter(c => c !== o).map(c => c.name)];
    D.listEditor({
      title: 'Define Load Combination', list: m.combos, kind: 'combo', sel, sub: o => o.type,
      make: () => ({ name: 'COMB', type: 'Linear', items: [{ c: opts()[0], sf: 1 }] }),
      fields: [['name', 'Name', 'text'], ['type', 'Type', 'select', ['Linear', 'Envelope']]],
      extra: (o, redraw) => {
        const tb = h('table', { class: 't' }, h('tr', {}, h('th', {}, 'Case / combination'), h('th', {}, 'Factor'), h('th', {}, '')));
        o.items.forEach((it, k) => { const s = h('select', { onchange: e => { it.c = e.target.value; } }); opts(o).forEach(p => s.append(h('option', { value: p }, p))); s.value = it.c; tb.append(h('tr', {}, h('td', { class: 'l' }, s), h('td', {}, h('input', { type: 'number', step: 'any', value: it.sf, onchange: e => { it.sf = parseFloat(e.target.value) || 0; } })), h('td', {}, h('a', { href: '#', onclick: e => { e.preventDefault(); o.items.splice(k, 1); redraw(); } }, 'delete')))); });
        return h('div', {}, tb, h('div', { class: 'btns' }, btn('+ Add', () => { o.items.push({ c: opts(o)[0], sf: 1 }); redraw(); }),
          btn('Generate code combinations (SNI 1726 / ASCE 7-16)…', () => { D.close(); OS.ComboGen.dialog(); })),
          h('div', { class: 'note' }, 'Combinations are computed in the runner from linear cases, nonlinear static (final state) and response spectrum (± envelope). A combination may use combinations listed above it. Pushover and NLTHA are not combined.'));
      },
    });
  };
  D.genCombos = () => OS.ComboGen ? OS.ComboGen.dialog() : D.genCombosOld();
  D.genCombosOld = () => {
    const m = M(); const has = n => m.cases.some(c => c.name === n);
    const D_ = ['DEAD', 'SIDL'].filter(has), L = has('LIVE') ? 'LIVE' : null, EX = has('RSX') ? 'RSX' : null, EY = has('RSY') ? 'RSY' : null;
    if (!D_.length) return OS.say('Needs a DEAD case (and optionally SIDL, LIVE, RSX, RSY).');
    const sds = (m.functions.find(f => f.type === 'RS') || {}).SDS || 0.8, ev = 0.2 * sds;
    const mk = (name, d, l, ex, ey) => ({ name, type: 'Linear', items: [...D_.map(c => ({ c, sf: +d.toFixed(3) })), ...(L && l ? [{ c: L, sf: l }] : []), ...(ex && EX ? [{ c: EX, sf: ex }] : []), ...(ey && EY ? [{ c: EY, sf: ey }] : [])] });
    const out = [mk('U1: 1.4D', 1.4, 0), mk('U2: 1.2D+1.6L', 1.2, 1.6)];
    if (EX || EY) { out.push(mk('U3: (1.2+0.2SDS)D+L+Ex+0.3Ey', 1.2 + ev, 1, 1, 0.3), mk('U4: (1.2+0.2SDS)D+L+0.3Ex+Ey', 1.2 + ev, 1, 0.3, 1), mk('U5: (0.9-0.2SDS)D+Ex+0.3Ey', 0.9 - ev, 0, 1, 0.3), mk('U6: (0.9-0.2SDS)D+0.3Ex+Ey', 0.9 - ev, 0, 0.3, 1)); }
    out.push({ name: 'ENVELOPE-ULT', type: 'Envelope', items: out.map(c => ({ c: c.name, sf: 1 })) });
    A().snapshot(); m.combos = m.combos.filter(c => !out.some(o => o.name === c.name)).concat(out); A().toast(out.length + ' combinations created (ρ = 1 assumed)'); D.combos(out[0].name);
  };

  // ---------- mass source, diaphragms, options ----------
  D.massSource = () => {
    const m = M(), ms = m.massSource; A().snapshot();
    const tb = h('table', { class: 't' });
    const draw = () => { tb.innerHTML = ''; tb.append(h('tr', {}, h('th', {}, 'Load pattern'), h('th', {}, 'Pengali'), h('th', {}, ''))); ms.patterns.forEach((p, k) => { const s = h('select', { onchange: e => { p.pat = e.target.value; } }); m.patterns.forEach(q => s.append(h('option', { value: q.name }, q.name))); s.value = p.pat; tb.append(h('tr', {}, h('td', { class: 'l' }, s), h('td', {}, h('input', { type: 'number', step: 'any', value: p.sf, onchange: e => { p.sf = parseFloat(e.target.value) || 0; } })), h('td', {}, h('a', { href: '#', onclick: e => { e.preventDefault(); ms.patterns.splice(k, 1); draw(); } }, 'delete')))); }); };
    draw();
    const dirs = h('div', {}, ...['X', 'Y', 'Z'].map((d, k) => h('label', { style: { marginRight: '12px' } }, h('input', { type: 'checkbox', checked: ms.dirs[k], onchange: e => { ms.dirs[k] = e.target.checked; } }), ' Mass direction ' + d)));
    D.open('Mass Source', h('div', {}, h('label', {}, h('input', { type: 'checkbox', checked: ms.selfWeight, onchange: e => { ms.selfWeight = e.target.checked; } }), ' Include element self-weight mass'),
      h('h4', {}, 'Mass from load patterns (gravity load ÷ g)'), tb, h('div', { class: 'btns' }, btn('+ Add', () => { ms.patterns.push({ pat: m.patterns[0].name, sf: 1 }); draw(); })), h('h4', {}, 'Mass directions'), dirs,
      h('div', { class: 'note' }, 'Mass is lumped at the joints. With rigid diaphragms the floor rotational inertia follows from the distribution of joint masses.')), null, '620px');
  };
  D.diaphragms = () => {
    const m = M(); A().snapshot();
    const list = h('div', {}, ...m.stories.slice(1).map(s => { const sel = h('select', { onchange: e => { const v = e.target.value; m.diaphragms[s.name] = v === 'rigid' ? true : v === 'semi' ? 'semi' : false; } },
      h('option', { value: 'rigid' }, 'Rigid'), h('option', { value: 'semi' }, 'Semi-rigid (slab membrane shells)'), h('option', { value: 'none' }, 'None'));
      sel.value = m.diaphragms[s.name] === 'semi' ? 'semi' : m.diaphragms[s.name] ? 'rigid' : 'none'; return h('div', {}, sel, ` ${s.name} (Z = ${s.elev} m)`); }));
    D.open('Floor Diaphragms', h('div', {}, list, h('div', { class: 'btns' }, btn('All', () => { m.stories.slice(1).forEach(s => { m.diaphragms[s.name] = true; }); D.diaphragms(); }), btn('None', () => { m.diaphragms = {}; D.diaphragms(); })),
      h('div', { class: 'note' }, 'Rigid: rigidDiaphragm with the master at the floor’s center of mass; every joint on the floor elevation that is connected to an element becomes a slave. Semi-rigid: the Membrane slabs of the floor are also meshed into shells (ShellMITC4, ElasticMembranePlateSection with the slab E × in-plane modifier and t; plate bending scaled to 1 % so gravity loads still follow the yield-line distribution to the beams). Set the in-plane modifier on the slab section (e.g. 0.25–0.5 for a cracked slab). Shell slabs (model Shell) already act as semi-rigid diaphragms when the floor is not rigid.')), null, '560px');
  };
  D.analysisOptions = () => {
    const s = M().settings, pc = OS.pcSettings(); A().snapshot();
    D.open('Analysis Options', h('div', {}, D.form(s, [['meshSize', 'Max shell mesh size', 'num', 'm'], ['pdelta', 'P-Delta on columns (geomTransf PDelta)', 'check'], ['rigidZone', 'Rigid-zone factor (rigid end offsets)', 'num', '0 = off (centre-line model, default) … 1 = fully rigid joint; offsets from the connectivity: ½ column width at beam ends, ½ beam depth at column ends (geomTransf -jntOffset). 0.5 is a common choice for RC frames'], ['intPts', 'Integration points (forceBeamColumn)', 'num', 'Lobatto'], ['rigidK', '"Rigid" stiffness for releases', 'num', 'kN/m'], ['loadSeg', 'Edge-beam segments (membrane slabs)', 'num', 'for triangular/trapezoidal profiles'], ['snaps', 'Stored steps (post)', 'num', 'snapshots kept for post-processing (pushover/NLTHA/nonlinear static)'], ['snapMB', 'Max. size of stored steps per case', 'num', 'MB (default 60; large fiber models store fewer steps so the results stay loadable)'], ['ckptMin', 'Save partial results of a long pushover / time history every', 'num', 'min (default 10, 0 = off) — lets a stopped run be resumed and its partial results viewed'], ['g', 'Gravity acceleration', 'num', 'm/s²'],
      ['hdr', 'Story drift check (SNI 1726:2019 §7.8.6, §7.12.1)', 'hdr'], ['driftLimit', 'Allowable story drift Δa/hsx', 'num', 'Table 20, other structures: 0.020 (risk category I–II), 0.015 (III), 0.010 (IV); default 0.020'],
      ['driftCd', 'Cd — deflection amplification factor', 'num', 'Table 12 (e.g. SRPMK 5.5, SRBKK 5, dual system 5.5); elastic results × Cd/Ie; default 1'], ['driftIe', 'Ie — seismic importance factor', 'num', 'Table 4: 1.0 (I–II), 1.25 (III), 1.5 (IV); default 1'],
      ['driftRho', 'ρ — redundancy factor (limit Δa/ρ)', 'num', '§7.12.1.1: moment frames in SDC D–F use Δa/ρ (ρ = 1.0 or 1.3); default 1']]), D.form(pc, [
      ['hdr', 'Computer (this PC — saved on this computer, not in the model)', 'hdr'], ['parallel', `Parallel analysis processes (this PC: ${(OS.Local && OS.Local.info && OS.Local.info.cpu) || '?'} logical processors, ${(OS.Local && OS.Local.info && OS.Local.info.ram) || '?'} GB RAM → Auto = ${OS.autoParallel ? OS.autoParallel() : '?'})`, 'select', ['Auto', '1', '2', '3', '4', '6', '8', '12', '16', '24', '32']],
      ['threads', 'Math threads per process (BLAS)', 'select', ['Auto', '1', '2', '4', '8']]], () => OS.pcSettings(pc)), h('div', { class: 'note' }, 'OpenSees solves one analysis on one core. Auto = half the logical processors (about the number of physical cores), but not more than one process per 2 GB of RAM. Parallel processes run the heavy nonlinear cases (pushover, time history, IDA) at the same time, each on its own core; every process recomputes its preceding case (e.g. gravity), so memory use grows with the number of processes. Linear, modal and response-spectrum cases and the combinations stay in the main process. IDA records are split with the IDA case’s own "parallel" setting. Math threads: 1 avoids oversubscription when many processes run; Auto leaves the library default. They are stored on this computer, so the same model can use other values on another PC (e.g. i7 vs i9).')), null, '600px');
  };
  // Solver settings → M.settings.solver, read by the runner (constraints / numberer / system / test / algorithm / TH integrator)
  D.solverSettings = () => {
    const s = M().settings; A().snapshot();
    s.solver = Object.assign({ constraints: 'Transformation', numberer: 'RCM', system: 'Auto', test: 'NormDispIncr', tol: 1e-6, maxIter: 50, algorithm: 'Newton', fallback: true,
      thIntegrator: 'Newmark', gamma: 0.5, beta: 0.25, alphaHHT: 0.9, rhoInf: 0.8, substeps: 4, penalty: 1e12, eleIter: 30, eleTol: 1e-12 }, s.solver || {});
    const v = s.solver, th = o => o.solver.thIntegrator;
    const ret = h('div', {}, D.form(s, [
      ['hdr', 'Equation solving', 'hdr'],
      ['solver.constraints', 'constraints (handler)', 'select', ['Transformation', 'Penalty', 'Lagrange', 'Plain']], ['solver.penalty', 'Penalty factor α', 'num', '', o => o.solver.constraints === 'Penalty'],
      ['solver.numberer', 'numberer', 'select', ['RCM', 'AMD', 'Plain']],
      ['solver.system', 'system (linear solver)', 'select', ['Auto', 'UmfPack', 'SparseGeneral', 'BandGeneral', 'BandSPD', 'ProfileSPD', 'FullGeneral']],
      ['hdr', 'Nonlinear iteration', 'hdr'],
      ['solver.test', 'test (convergence criterion)', 'select', ['NormDispIncr', 'EnergyIncr', 'NormUnbalance', 'RelativeNormDispIncr', 'RelativeEnergyIncr', 'RelativeNormUnbalance']],
      ['solver.tol', 'Tolerance', 'num'], ['solver.maxIter', 'Max iterations per step', 'num', '(pushover uses at least 100)'],
      ['solver.algorithm', 'algorithm', 'select', ['Newton', 'NewtonInitial', 'ModifiedNewton', 'ModifiedNewtonInitial', 'KrylovNewton', 'NewtonLineSearch', 'BFGS', 'Broyden']],
      ['solver.fallback', 'If a step fails, try the other algorithms (Newton, ModifiedNewton -initial, KrylovNewton, NewtonLineSearch, BFGS), then substeps', 'check'],
      ['hdr', 'Time history (transient)', 'hdr'],
      ['solver.thIntegrator', 'integrator', 'select', ['Newmark', 'HHT', 'GeneralizedAlpha', 'TRBDF2']],
      ['solver.gamma', 'Newmark γ', 'num', '0.5 = no numerical damping', o => th(o) === 'Newmark'], ['solver.beta', 'Newmark β', 'num', '0.25 average acc. · 1/6 linear acc.', o => th(o) === 'Newmark'],
      ['solver.alphaHHT', 'HHT α', 'num', '0.67–1.0 (1 = Newmark avg. acc.)', o => th(o) === 'HHT'],
      ['solver.rhoInf', 'ρ∞ spectral radius', 'num', '0–1; αM=(2−ρ)/(1+ρ), αF=1/(1+ρ)', o => th(o) === 'GeneralizedAlpha'],
      ['solver.substeps', 'Substeps when a step fails', 'num', 'Δt / n'],
      ['hdr', 'Elements', 'hdr'], ['solver.eleIter', 'forceBeamColumn: element iterations', 'num', 'OpenSees default 10'], ['solver.eleTol', 'forceBeamColumn: element tolerance', 'num', 'default 1e-12']
    ], () => {}), h('div', { class: 'note' },
      'Defaults reproduce the earlier behaviour. Notes: SPD/SYM systems need a symmetric stiffness — use them only for linear or symmetric problems; ',
      'EnergyIncr / NormUnbalance tolerances have different scales (e.g. 1e-8 / 1e-3 kN); HHT and Generalized-α add numerical damping of high modes, ',
      'useful for stiff wall/hinge models. The chosen settings are printed in the run log.'), h('div', { class: 'btns' }, btn('Reset to defaults', () => { delete s.solver; D.close && D.close(); D.solverSettings(); })));
    void v; D.open('Solver Settings (OpenSees analysis objects)', ret, null, '640px');
  };
  D.runCases = () => {
    const m = M(); A().snapshot();
    D.open('Load Cases to Run', h('div', {}, ...m.cases.map(c => h('div', {}, h('label', {}, h('input', { type: 'checkbox', checked: !(c.run === false || c.run === 'tidak'), onchange: e => { c.run = e.target.checked ? 'ya' : 'tidak'; } }), ` ${c.name} — ${c.type}`)))), [btn('Cancel', () => D.cancel()), btn('OK', () => D.close(), 'pri'), OS.Local && OS.Local.ok ? btn('OK & Run…', () => { D.close(); OS.Local.runDialog(); }) : null].filter(Boolean), '480px');
  };

  // ---------- stories & grids ----------
  D.storiesGrids = () => {
    const m = M(); const st = OS.clone(m.stories), gx = OS.clone(m.grids.x), gy = OS.clone(m.grids.y);
    st.forEach((s, i) => { s._old = s.elev; s.h = i ? +(s.elev - st[i - 1].elev).toFixed(4) : 0; }); gx.forEach(g => { g._old = g.c; }); gy.forEach(g => { g._old = g.c; });
    const tS = h('table', { class: 't' }), tX = h('table', { class: 't' }), tY = h('table', { class: 't' });
    const drawS = () => {
      tS.innerHTML = ''; tS.append(h('tr', {}, h('th', {}, 'Story'), h('th', {}, 'Height (m)'), h('th', {}, 'Elevation (m)'), h('th', { title: 'Stories with the same master are selected / assigned together when the story scope (status bar) is "Similar stories"' }, 'Similar to'), h('th', {}, '')));
      let z = st[0].elev; st.forEach((s, i) => { if (i) { z += s.h; s.elev = +z.toFixed(4); } });
      st.slice().reverse().forEach(s => { const i = st.indexOf(s); tS.append(h('tr', {}, h('td', { class: 'l' }, h('input', { value: s.name, onchange: e => { s.name = e.target.value.trim() || s.name; } })), h('td', {}, i ? h('input', { type: 'number', step: 'any', value: s.h, onchange: e => { s.h = parseFloat(e.target.value) || s.h; drawS(); } }) : '—'), h('td', {}, s.elev.toFixed(3)),
        h('td', {}, i ? (() => { const sel = h('select', { onchange: e => { s.similarTo = e.target.value || undefined; } }, h('option', { value: '' }, '—'), ...st.filter((x, k) => k && x !== s).map(x => h('option', { value: x.name }, x.name))); sel.value = s.similarTo || ''; return sel; })() : ''),
        h('td', {}, i ? h('a', { href: '#', onclick: e => { e.preventDefault(); st.splice(i, 1); drawS(); } }, 'delete') : ''))); });
    };
    const drawG = (t, list, ax) => { t.innerHTML = ''; t.append(h('tr', {}, h('th', {}, 'Grid ' + ax), h('th', {}, 'Coordinate (m)'), h('th', {}, ''))); list.forEach((g, i) => t.append(h('tr', {}, h('td', { class: 'l' }, h('input', { value: g.id, onchange: e => { g.id = e.target.value.trim() || g.id; } })), h('td', {}, h('input', { type: 'number', step: 'any', value: g.c, onchange: e => { g.c = parseFloat(e.target.value); } })), h('td', {}, h('a', { href: '#', onclick: e => { e.preventDefault(); list.splice(i, 1); drawG(t, list, ax); } }, 'delete'))))); };
    drawS(); drawG(tX, gx, 'X'); drawG(tY, gy, 'Y');
    const body = h('div', { class: 'cols2', style: { gridTemplateColumns: '1.2fr 1fr 1fr' } },
      h('div', {}, h('h4', {}, 'Story'), tS, h('div', { class: 'btns' }, btn('+ Story above', () => { st.push({ name: 'Story' + st.length, h: st[st.length - 1].h || 3.5, elev: 0 }); drawS(); }))),
      h('div', {}, h('h4', {}, 'Grid X'), tX, h('div', { class: 'btns' }, btn('+ Grid X', () => { const l = gx[gx.length - 1]; gx.push({ id: String.fromCharCode(65 + gx.length), c: l ? l.c + 6 : 0 }); drawG(tX, gx, 'X'); }))),
      h('div', {}, h('h4', {}, 'Grid Y'), tY, h('div', { class: 'btns' }, btn('+ Grid Y', () => { const l = gy[gy.length - 1]; gy.push({ id: String(gy.length + 1), c: l ? l.c + 6 : 0 }); drawG(tY, gy, 'Y'); }))));
    D.open('Story & Grid', h('div', {}, body, h('div', { class: 'note' }, 'Changing a story height or grid coordinate moves the model joints on that elevation/grid line.')),
      [btn('Cancel', () => D.close()), btn('OK', () => {
        A().snapshot();
        const mv = (axis, list) => list.forEach(g => { if (g._old != null && Math.abs(g._old - g.c) > 1e-9) m.nodes.forEach(n => { if (Math.abs(n[axis] - g._old) < 1e-4) n['_' + axis] = g.c; }); });
        mv('z', st.map(s => ({ _old: s._old, c: s.elev }))); mv('x', gx); mv('y', gy);
        m.nodes.forEach(n => ['x', 'y', 'z'].forEach(a => { if (n['_' + a] != null) { n[a] = n['_' + a]; delete n['_' + a]; } }));
        const oldNames = m.stories.map(s => s.name);
        m.stories = st.map(s => Object.assign({ name: s.name, elev: s.elev }, s.similarTo && st.some(x => x.name === s.similarTo && x !== s) ? { similarTo: s.similarTo } : {})).sort((a, b) => a.elev - b.elev);
        m.stories.forEach((s, i) => { if (oldNames[i] && oldNames[i] !== s.name && m.diaphragms[oldNames[i]] != null) { m.diaphragms[s.name] = m.diaphragms[oldNames[i]]; } if (i && m.diaphragms[s.name] == null) m.diaphragms[s.name] = true; });
        m.grids.x = gx.map(g => ({ id: g.id, c: g.c })).sort((a, b) => a.c - b.c); m.grids.y = gy.map(g => ({ id: g.id, c: g.c })).sort((a, b) => a.c - b.c);
        D.close(); A().viewer.fit();
      }, 'pri')], true);
  };

  // ---------- assign ----------
  const need = (k) => { const so = A().selObjs(); if (!so[k].length) { A().toast({ nodes: 'Select joints first', frames: 'Select frames first', areas: 'Select slabs/walls first' }[k], 2500); return null; } return so[k]; };
  D.assignRestraint = () => {
    const ns = need('nodes'); if (!ns) return; const r = ns[0].restraint.slice();
    const cbs = ['UX', 'UY', 'UZ', 'RX', 'RY', 'RZ'].map((d, k) => h('label', { style: { marginRight: '10px' } }, h('input', { type: 'checkbox', checked: !!r[k], 'data-k': k, onchange: e => { r[k] = e.target.checked ? 1 : 0; } }), ' ' + d));
    const box = h('div', {}, ...cbs);
    const preset = (v) => { v.forEach((x, k) => { r[k] = x; box.querySelectorAll('input')[k].checked = !!x; }); };
    D.open(`Restraints — ${ns.length} joints`, h('div', {}, h('div', { class: 'btns' }, btn('Fixed', () => preset([1, 1, 1, 1, 1, 1])), btn('Pinned', () => preset([1, 1, 1, 0, 0, 0])), btn('Roller (Z)', () => preset([0, 0, 1, 0, 0, 0])), btn('Free', () => preset([0, 0, 0, 0, 0, 0]))), box),
      [btn('Cancel', () => D.close()), btn('Apply', () => { A().snapshot(); ns.forEach(n => { n.restraint = r.slice(); }); D.close(); }, 'pri')], '520px');
  };
  D.assignSpring = () => {
    const ns = need('nodes'); if (!ns) return; const s = h('select'); ['(none)', ...M().links.map(l => l.name)].forEach(n => s.append(h('option', { value: n }, n)));
    D.open(`Support Springs — ${ns.length} joints`, h('div', {}, A().row('Link properties', s), h('div', { class: 'note' }, 'The spring connects the joint to ground (zeroLength). Remove the translational restraints at that joint so the spring works. Edit properties in Define › Links / Springs.')),
      [btn('Define…', () => D.links()), btn('Apply', () => { A().snapshot(); ns.forEach(n => { n.spring = s.value === '(none)' ? null : s.value; if (n.spring) { const lp = M().links.find(l => l.name === n.spring); lp.dofs.forEach((d, k) => { if (d.on) n.restraint[k] = 0; }); } }); D.close(); }, 'pri')], '520px');
  };
  const patSel = () => { const s = h('select'); M().patterns.forEach(p => s.append(h('option', { value: p.name }, p.name))); return s; };
  const modeSel = () => { const s = h('select'); [['add', 'Add to existing loads'], ['replace', 'Replace this pattern’s loads'], ['delete', 'Delete this pattern’s loads']].forEach(([v, t]) => s.append(h('option', { value: v }, t))); return s; };
  D.assignNodalLoad = () => {
    const ns = need('nodes'); if (!ns) return; const ps = patSel(), md = modeSel(); const F = [0, 0, 0, 0, 0, 0];
    const ins = ['Fx (kN)', 'Fy (kN)', 'Fz (kN)', 'Mx (kNm)', 'My (kNm)', 'Mz (kNm)'].map((l, k) => A().row(l, h('input', { type: 'number', step: 'any', value: 0, onchange: e => { F[k] = parseFloat(e.target.value) || 0; } })));
    D.open(`Joint Load — ${ns.length} joints`, h('div', {}, A().row('Load pattern', ps), A().row('Option', md), ...ins, h('div', { class: 'small muted' }, 'Global direction. Gravity = negative Fz.')),
      [btn('Cancel', () => D.close()), btn('Apply', () => { A().snapshot(); const L = M().loads; ns.forEach(n => { if (md.value !== 'add') L.nodal = L.nodal.filter(l => !(l.node === n.id && l.pat === ps.value)); if (md.value !== 'delete') L.nodal.push({ node: n.id, pat: ps.value, F: F.slice() }); }); D.close(); A().viewer.opts.showLoads = md.value === 'delete' ? null : ps.value; A().dirtyAll(); A().toast(md.value === 'delete' ? 'Loads deleted' : `Loads assigned (pattern ${ps.value}) — shown in the view; hide via Display › Show Loads`, 3500); }, 'pri')], '480px');
  };
  // one entry point for loads (toolbar "Load", Assign › Loads…): picks the joint / frame / area dialog from the selection
  D.assignLoad = () => {
    const so = A().selObjs(), k = [['nodes', 'Joint loads (point forces / moments)', D.assignNodalLoad], ['frames', 'Frame distributed loads (kN/m)', D.assignFrameLoad], ['areas', 'Area uniform loads (kN/m²)', D.assignAreaLoad]].filter(([t]) => so[t].length);
    if (!k.length) return A().toast('Select joints, frames or slabs/walls first, then click Load', 3000);
    if (k.length === 1) return k[0][2]();
    D.open('Assign Loads — choose the object type', h('div', {}, h('div', { class: 'small muted', style: { marginBottom: '8px' } }, `Selection: ${so.nodes.length} joints, ${so.frames.length} frames, ${so.areas.length} areas.`),
      ...k.map(([t, l, fn]) => h('div', { style: { margin: '6px 0' } }, btn(l + ` (${so[t].length})`, () => fn(), 'pri')))), [btn('Cancel', () => D.close())], '460px');
  };
  D.assignFrameSection = () => {
    const fs = need('frames'); if (!fs) return; const s = h('select'); M().frameSections.forEach(x => s.append(h('option', { value: x.name }, x.name))); s.value = fs[0].sec;
    D.open(`Frame Section — ${fs.length} frames`, A().row('Section', s), [btn('Define…', () => D.frameSections()), btn('Apply', () => { A().snapshot(); fs.forEach(f => { f.sec = s.value; }); D.close(); }, 'pri')], '460px');
  };
  D.assignReleases = () => {
    const fs = need('frames'); if (!fs) return; const r = { i: fs[0].rel.i.slice(), j: fs[0].rel.j.slice() };
    const grid = h('table', { class: 't' }, h('tr', {}, h('th', {}, ''), h('th', {}, 'M2 (weak)'), h('th', {}, 'M3 (strong)'), h('th', {}, 'Torsion T')));
    ['i', 'j'].forEach(e => grid.append(h('tr', {}, h('td', {}, 'End ' + e.toUpperCase()), ...[0, 1, 2].map(k => h('td', { style: { textAlign: 'center' } }, h('input', { type: 'checkbox', checked: !!r[e][k], onchange: ev => { r[e][k] = ev.target.checked ? 1 : 0; } }))))));
    D.open(`Frame End Releases — ${fs.length} frames`, h('div', {}, grid, h('div', { class: 'note' }, 'Releases are modelled as a duplicate joint + zeroLength (rigid translations, released rotations very soft). Do not release torsion at both ends (mechanism).'), h('div', { class: 'btns' }, btn('M2+M3 release, both ends', () => { r.i = [1, 1, 0]; r.j = [1, 1, 0]; D.close(); A().snapshot(); fs.forEach(f => { f.rel = OS.clone(r); }); A().changed(); }))),
      [btn('Cancel', () => D.close()), btn('Apply', () => { A().snapshot(); fs.forEach(f => { f.rel = OS.clone(r); }); D.close(); }, 'pri')], '560px');
  };
  D.assignAngle = () => {
    const fs = need('frames'); if (!fs) return; const inp = h('input', { type: 'number', value: fs[0].angle || 0 });
    D.open('Local Axis Angle', A().row('Angle (°)', inp), [btn('Apply', () => { A().snapshot(); fs.forEach(f => { f.angle = parseFloat(inp.value) || 0; }); D.close(); }, 'pri')], '420px');
  };
  D.assignFrameLoad = () => {
    const fs = need('frames'); if (!fs) return; const ps = patSel(), md = modeSel(); const dir = h('select'); ['Gravity', 'X', 'Y', 'Z'].forEach(d => dir.append(h('option', { value: d }, d))); const w = h('input', { type: 'number', step: 'any', value: 5 });
    D.open(`Frame Distributed Load — ${fs.length} frames`, h('div', {}, A().row('Load pattern', ps), A().row('Option', md), A().row('Direction (global)', dir), A().row('w (kN/m)', w), h('div', { class: 'small muted' }, 'Gravity = downward (global −Z). Converted to element local axes (eleLoad -beamUniform).')),
      [btn('Cancel', () => D.close()), btn('Apply', () => { A().snapshot(); const L = M().loads; fs.forEach(f => { if (md.value !== 'add') L.frame = L.frame.filter(l => !(l.frame === f.id && l.pat === ps.value)); if (md.value !== 'delete') L.frame.push({ frame: f.id, pat: ps.value, dir: dir.value, w: parseFloat(w.value) || 0 }); }); D.close(); A().viewer.opts.showLoads = md.value === 'delete' ? null : ps.value; A().dirtyAll(); A().toast(md.value === 'delete' ? 'Loads deleted' : `Loads assigned (pattern ${ps.value}) — shown in the view; hide via Display › Show Loads`, 3500); }, 'pri')], '480px');
  };
  D.assignMonitor = () => {
    // monitoring points = laboratory instruments, recorded every step of nonlinear static / pushover / NLTHA cases
    const so = A().selObjs(), ns = so.nodes, fs = so.frames, m = M(); m.monitors = m.monitors || [];
    const TY = [['disp', 'Displacement transducer (joint displacement)'], ['rot', 'Inclinometer (joint rotation)'], ['lvdt', 'LVDT between two joints (relative displacement)'], ['loadcell', 'Load cell (sum of support reactions)'], ['force', 'Element end force (local axes)'], ['strain', 'Strain gauge (fiber strain / stress at an end section)']];
    const o = { type: ns.length ? 'disp' : 'force', dof: 'X', comp: 'M3', end: 'i', y: 0, z: 0, name: '' };
    const dofs = t => t === 'rot' ? ['RX', 'RY', 'RZ'] : t === 'lvdt' ? ['axis', 'X', 'Y', 'Z'] : t === 'loadcell' ? ['X', 'Y', 'Z', 'RX', 'RY', 'RZ'] : t === 'strain' ? ['strain', 'stress'] : ['X', 'Y', 'Z'];
    const lbl = mo => mo.type === 'lvdt' ? `${mo.node} → ${mo.node2}, ${mo.dof}` : mo.type === 'loadcell' ? `${(mo.nodes || []).length} joints, ${mo.dof}` : mo.type === 'force' ? `frame ${mo.frame} end ${mo.end}, ${mo.comp}` : mo.type === 'strain' ? `frame ${mo.frame} end ${mo.end}, y = ${mo.y} mm, z = ${mo.z} mm, ${mo.dof}` : `joint ${mo.node}, ${mo.dof}`;
    const list = h('div', { class: 'small' });
    const relist = () => { list.innerHTML = ''; if (!m.monitors.length) list.append(h('div', { class: 'muted' }, 'none')); m.monitors.forEach((mo, k) => list.append(h('div', { style: { display: 'flex', gap: '6px', alignItems: 'center' } }, h('input', { type: 'text', value: mo.name, style: { width: '110px' }, onchange: e => { mo.name = e.target.value.trim() || mo.name; } }), h('span', {}, `${(TY.find(t => t[0] === (mo.type || 'disp')) || TY[0])[1].split(' (')[0]} — ${lbl(Object.assign({ type: 'disp' }, mo))}`), btn('×', () => { m.monitors.splice(k, 1); relist(); })))); };
    relist();
    const form = D.form(o, [['type', 'Instrument', 'select', TY.map(t => t[0])], ['dof', 'Direction / quantity', 'select', x => dofs(x.type)], ['comp', 'Force component', 'select', ['N', 'V2', 'V3', 'T', 'M2', 'M3'], x => x.type === 'force'],
      ['end', 'Element end', 'select', ['i', 'j'], x => x.type === 'force' || x.type === 'strain'], ['y', 'Fiber y (local 2)', 'num', 'mm from the centroid', x => x.type === 'strain'], ['z', 'Fiber z (local 3)', 'num', 'mm from the centroid', x => x.type === 'strain'], ['name', 'Name (blank = automatic)', 'textE']], k => { if (k === 'type') o.dof = dofs(o.type)[0]; });
    const add = () => { const nm = () => o.name || ((o.type === 'strain' ? 'SG' : o.type === 'lvdt' ? 'LVDT' : o.type === 'loadcell' ? 'LC' : o.type === 'force' ? 'F' : o.type === 'rot' ? 'ROT' : 'D') + (m.monitors.length + 1));
      if (['disp', 'rot'].includes(o.type)) { if (!ns.length) return A().toast('Select joints first', 2500); ns.forEach(n => { if (!m.monitors.some(mo => (mo.type || 'disp') === o.type && mo.node === n.id && mo.dof === o.dof)) m.monitors.push({ type: o.type, node: n.id, dof: o.dof, name: nm() }); }); }
      else if (o.type === 'lvdt') { if (ns.length !== 2) return A().toast('Select exactly two joints (gauge ends)', 3000); m.monitors.push({ type: 'lvdt', node: ns[0].id, node2: ns[1].id, dof: o.dof, name: nm() }); }
      else if (o.type === 'loadcell') { if (!ns.length) return A().toast('Select the support joints of the load cell', 3000); m.monitors.push({ type: 'loadcell', nodes: ns.map(n => n.id), node: ns[0].id, dof: o.dof, name: nm() }); }
      else { if (!fs.length) return A().toast('Select frames first', 2500); fs.forEach(f => m.monitors.push({ type: o.type, frame: f.id, end: o.end, comp: o.comp, y: +o.y || 0, z: +o.z || 0, dof: o.dof, name: fs.length > 1 || !o.name ? nm() + (fs.length > 1 ? '' : '') : o.name })); }
      o.name = ''; relist(); form.rerender(); };
    D.open(`Monitoring Points (instruments) — ${ns.length} joints, ${fs.length} frames selected`, h('div', {}, form, h('div', { class: 'btns' }, btn('+ Add for the selection', add, 'pri')),
      h('div', { class: 'note' }, 'Recorded every step of nonlinear static, pushover (cyclic protocols included) and time-history cases, like the instruments of a laboratory test. Units: m, rad, kN, kNm; strain without unit, stress kPa. Fiber strain / stress needs a fiber element (force- or displacement-based beam-column with a fiber section); y and z are measured from the section centroid in the local axes. A load cell gives the force on the specimen (minus the sum of the reactions). Results › Charts plots each point against the step or the load; Results › Compare with experiment overlays a measured instrument record; the data export to Excel with the results.'),
      h('h4', {}, 'Monitoring points of the model'), list), [btn('Delete all', () => { m.monitors = []; relist(); }), btn('Close', () => { A().snapshot(); D.close(); }, 'pri')], '640px');
  };
  D.assignShellSection = () => {
    const as = need('areas'); if (!as) return; const s = h('select'); M().shellSections.forEach(x => s.append(h('option', { value: x.name }, `${x.name} (${x.kind})`))); s.value = as[0].sec;
    D.open(`Shell Section — ${as.length} areas`, A().row('Section', s), [btn('Define…', () => D.shellSections()), btn('Apply', () => { A().snapshot(); as.forEach(a => { a.sec = s.value; }); D.close(); }, 'pri')], '460px');
  };
  D.assignAreaLoad = () => {
    const as = need('areas'); if (!as) return; const ps = patSel(), md = modeSel(); const q = h('input', { type: 'number', step: 'any', value: 2.5 });
    D.open(`Area Uniform Load — ${as.length} areas`, h('div', {}, A().row('Load pattern', ps), A().row('Option', md), A().row('q (kN/m²) gravity', q)),
      [btn('Cancel', () => D.close()), btn('Apply', () => { A().snapshot(); const L = M().loads; as.forEach(a => { if (md.value !== 'add') L.area = L.area.filter(l => !(l.area === a.id && l.pat === ps.value)); if (md.value !== 'delete') L.area.push({ area: a.id, pat: ps.value, q: parseFloat(q.value) || 0 }); }); D.close(); A().viewer.opts.showLoads = md.value === 'delete' ? null : ps.value; A().dirtyAll(); A().toast(md.value === 'delete' ? 'Loads deleted' : `Loads assigned (pattern ${ps.value}) — shown in the view; hide via Display › Show Loads`, 3500); }, 'pri')], '460px');
  };

  // ---------- edit helpers ----------
  D.replicate = () => {
    const so = A().selObjs(); if (!so.frames.length && !so.areas.length) return A().toast('Select frames/areas to replicate');
    const m = M(); const z0 = Math.min(...so.frames.flatMap(f => [OS.nodeById(m, f.i).z, OS.nodeById(m, f.j).z]), ...so.areas.flatMap(a => a.nodes.map(n => OS.nodeById(m, n).z)));
    const k0 = m.stories.findIndex(s => s.elev >= z0 - 1e-6);
    const boxes = m.stories.map((s, k) => k > 0 ? h('div', {}, h('label', {}, h('input', { type: 'checkbox', 'data-k': k }), ` ${s.name} (${s.elev} m)`)) : null);
    D.open('Replicate to Stories', h('div', {}, h('div', { class: 'small muted' }, 'Objects are copied with a vertical offset equal to the story elevation difference (the lowest story of the selection is the reference).'), ...boxes), [btn('Apply', () => {
      A().snapshot(); const ks = [...document.querySelectorAll('#modal input[data-k]')].filter(i => i.checked).map(i => +i.dataset.k);
      ks.forEach(k => {
        const dz = m.stories[k].elev - m.stories[Math.max(0, k0)].elev; if (Math.abs(dz) < 1e-9) return; const N = id => { const n = OS.nodeById(m, id); return OS.getNode(m, n.x, n.y, +(n.z + dz).toFixed(4)); };
        so.frames.forEach(f => { const nf = OS.addFrame(m, N(f.i), N(f.j), f.sec, f.kind); nf.rel = OS.clone(f.rel); nf.angle = f.angle; m.loads.frame.filter(l => l.frame === f.id).forEach(l => m.loads.frame.push(Object.assign({}, l, { frame: nf.id }))); });
        so.areas.forEach(a => { const na = OS.addArea(m, a.nodes.map(N), a.sec, a.kind); m.loads.area.filter(l => l.area === a.id).forEach(l => m.loads.area.push(Object.assign({}, l, { area: na.id }))); });
      });
      D.close();
    }, 'pri')], '440px');
  };
  D.selectBy = () => {
    const m = M(); const ty = h('select'); ['Frame section', 'Shell section', 'Frame type', 'Story (elevation)', 'Supports'].forEach(t => ty.append(h('option', {}, t)));
    const val = h('select'); const fill = () => { val.innerHTML = ''; const o = { 'Frame section': m.frameSections.map(s => s.name), 'Shell section': m.shellSections.map(s => s.name), 'Frame type': ['Column', 'Beam', 'Brace'], 'Story (elevation)': m.stories.map(s => s.name), 'Supports': ['all supports'] }[ty.value]; o.forEach(x => val.append(h('option', {}, x))); };
    ty.onchange = fill; fill();
    D.open('Select By', h('div', {}, A().row('Criteria', ty), A().row('Value', val)), [btn('Select', () => {
      const S = A().sel, v = val.value, t = ty.value;
      if (t === 'Frame section') m.frames.filter(f => f.sec === v).forEach(f => S.add(f.id));
      if (t === 'Shell section') m.areas.filter(f => f.sec === v).forEach(f => S.add(f.id));
      if (t === 'Frame type') m.frames.filter(f => f.kind === v).forEach(f => S.add(f.id));
      if (t === 'Story (elevation)') { const z = m.stories.find(s => s.name === v).elev; m.frames.filter(f => { const a = OS.nodeById(m, f.i), b = OS.nodeById(m, f.j); return Math.abs(Math.max(a.z, b.z) - z) < 1e-4; }).forEach(f => S.add(f.id)); m.areas.filter(a => Math.max(...a.nodes.map(n => OS.nodeById(m, n).z)) - z < 1e-4 && Math.max(...a.nodes.map(n => OS.nodeById(m, n).z)) - z > -1e-4).forEach(a => S.add(a.id)); }
      if (t === 'Supports') m.nodes.filter(n => n.restraint.some(x => x) || n.spring).forEach(n => S.add(n.id));
      D.close(); A().toast(S.size + ' objects selected');
    }, 'pri')], '440px');
  };
  D.pickPlan = () => { const m = M(); D.open('Choose Story Plan', h('div', {}, ...m.stories.slice().reverse().map(s => h('div', {}, btn(`${s.name} — Z ${s.elev} m`, () => { D.close(); A().viewer.setView('Plan', m.stories.indexOf(s)); })))), null, '360px'); };
  D.pickElev = () => { const m = M(); D.open('Choose Grid Elevation', h('div', { class: 'cols2' }, h('div', {}, h('h4', {}, 'Grid X (Y–Z elevation)'), ...m.grids.x.map(g => h('div', {}, btn(`Grid ${g.id} (X=${g.c})`, () => { D.close(); A().viewer.setView('Elev', { axis: 'x', c: g.c, id: g.id }); })))), h('div', {}, h('h4', {}, 'Grid Y (X–Z elevation)'), ...m.grids.y.map(g => h('div', {}, btn(`Grid ${g.id} (Y=${g.c})`, () => { D.close(); A().viewer.setView('Elev', { axis: 'y', c: g.c, id: g.id }); }))))), null, '520px'); };
  D.showLoads = () => { const s = h('select'); ['(hide)', ...M().patterns.map(p => p.name)].forEach(n => s.append(h('option', {}, n))); s.value = A().viewer.opts.showLoads || '(hide)'; D.open('Show Loads', A().row('Load pattern', s), [btn('OK', () => { A().viewer.opts.showLoads = s.value === '(hide)' ? null : s.value; D.close(); }, 'pri')], '400px'); };

  // ---------- new model ----------
  D.newModel = () => {
    const o = { name: 'Model1', nx: 3, ny: 3, dx: 6, dy: 6, ns: 4, h1: 4, h: 3.5, slab: 'Slab120', walls: 'none', base: 'Fixed', type: 'Building' };
    const f = D.form(o, [['name', 'Model name', 'text'], ['type', 'Template', 'select', ['Building', 'Grid only (empty)']], ['nx', 'Bays in X', 'num'], ['dx', 'Bay width X', 'num', 'm'], ['ny', 'Bays in Y', 'num'], ['dy', 'Bay width Y', 'num', 'm'],
      ['ns', 'Number of stories', 'num'], ['h1', 'First story height', 'num', 'm'], ['h', 'Typical story height', 'num', 'm'], ['slab', 'Slab', 'select', ['Slab120', 'SlabMembrane', 'none'], x => x.type === 'Building'], ['walls', 'Shear walls', 'select', ['none', 'core', 'perimeter'], x => x.type === 'Building'], ['base', 'Base supports', 'select', ['Fixed', 'Pinned'], x => x.type === 'Building']]);
    D.open('New Model — Initialization', h('div', {}, f, h('div', { class: 'note' }, 'The template uses default sections and materials (editable in Define). Example loads: SIDL 1.5 kN/m², Live 2.5 kN/m², perimeter wall 7 kN/m.')),
      [btn('Cancel', () => D.close()), btn('Buat Model', () => {
        A().snapshot(); const opt = Object.assign({}, o, { nx: Math.max(1, o.nx | 0), ny: Math.max(1, o.ny | 0), ns: Math.max(1, o.ns | 0) });
        let m;
        if (o.type === 'Building') m = OS.templateModel(opt);
        else { m = OS.templateModel(Object.assign({}, opt, { slab: 'none', walls: 'none' })); m.nodes = []; m.frames = []; m.areas = []; m.loads = { nodal: [], frame: [], area: [] }; }
        A().replaceModel(m); A().viewer.setView(o.type === 'Building' ? '3D' : 'Plan', o.type === 'Building' ? undefined : 1);
      }, 'pri')], '560px');
  };

  // ---------- check / run ----------
  D.checkModel = () => {
    let a; try { a = OS.buildAnalysis(M()); } catch (e) { return D.open('Check Model', h('div', { class: 'note' }, 'Error: ' + e.message)); }
    const tot = {};
    Object.entries(a.patterns).forEach(([k, p]) => { let fz = 0, fx = 0, fy = 0; Object.values(p.nodal).forEach(v => { fx += v[0]; fy += v[1]; fz += v[2]; }); p.ele.forEach(r => { const fr = a.frames.find(f => f.tag === r[0]); if (!fr) return; const ax = fr.axes, Lf = fr.Lf ?? fr.L; const w = [0, 1, 2].map(i => r[3] * ax.x[i] + r[1] * ax.y[i] + r[2] * ax.z[i]); fx += w[0] * Lf; fy += w[1] * Lf; fz += w[2] * Lf; }); tot[k] = [fx, fy, fz]; });
    const tb = h('table', { class: 't' }, h('tr', {}, h('th', {}, 'Load pattern'), h('th', {}, 'ΣFx (kN)'), h('th', {}, 'ΣFy (kN)'), h('th', {}, 'ΣFz (kN)')));
    Object.entries(tot).forEach(([k, v]) => tb.append(h('tr', {}, h('td', {}, k), ...v.map(x => h('td', {}, x.toFixed(1))))));
    const st = h('table', { class: 't' }); Object.entries(a.stats).forEach(([k, v]) => st.append(h('tr', {}, h('td', {}, k), h('td', {}, String(v)))));
    st.append(h('tr', {}, h('td', {}, 'Total mass'), h('td', {}, a.totalMass.toFixed(2) + ' ton  (' + (a.totalMass * a.g).toFixed(0) + ' kN)')));
    st.append(h('tr', {}, h('td', {}, 'Rigid diaphragms'), h('td', {}, String(a.diaphragms.length))));
    const chk = OS.modelChecks(M(), a), nErr = chk.filter(c => c.level === 'error').length, nW = chk.filter(c => c.level === 'warning').length;
    const ico = { error: '⛔', warning: '⚠', info: 'ℹ' };
    const chkList = h('table', { class: 't' }, h('tr', {}, h('th', {}, ''), h('th', {}, 'Check'), h('th', {}, '')), ...chk.map(c => h('tr', {}, h('td', {}, ico[c.level]), h('td', { style: { whiteSpace: 'normal', textAlign: 'left', fontFamily: 'inherit' } }, h('div', {}, c.msg), c.ids.length && c.level !== 'info' ? OS.Diag.objList(M(), c.ids, 8) : null),
      h('td', {}, c.ids.length ? h('button', { class: 'btn', onclick: () => OS.Diag.goTo(c.ids) }, c.ids.length > 1 ? 'Show all ' + c.ids.length : 'Go to') : ''))));
    const eig = h('div', { class: 'small muted' }, OS.Local && OS.Local.ok ? 'Mechanism check: runs an eigen analysis of the model in OpenSees (a few seconds); a period above 50 s or a failed eigen solution means a part of the structure can move without resistance.' : 'Mechanism check (eigen analysis in OpenSees) needs the desktop program.');
    const eigBtn = OS.Local && OS.Local.ok ? h('button', { class: 'btn', onclick: async () => { eig.textContent = 'Running eigen analysis …'; try {
      const r = await fetch('/api/commands', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ script: OS.makePython(M()).py, eigen: true }) }).then(x => x.json());
      const T = r.eigen; eig.innerHTML = '';
      if (!T) eig.append(h('div', { class: 'note' }, '⛔ The eigen analysis failed — usually a mechanism (unrestrained part, missing connection or support) or no mass. Log: ' + (r.log || '').slice(-600)));
      else { const bad = T.filter(t => !(t > 0 && t < 50)); eig.append(h('div', { class: bad.length ? 'note' : 'okbox' }, (bad.length ? '⛔ Possible mechanism: ' : '✓ No mechanism found. ') + 'Periods: ' + T.map((t, i) => `T${i + 1} = ${t >= 1e8 ? '∞' : t >= 1000 ? t.toExponential(2) : t.toFixed(3)} s`).join(', '))); }
    } catch (e) { eig.textContent = 'Error: ' + e.message; } } }, 'Check for mechanisms (eigen)') : null;
    D.open('Check Model', h('div', {}, h('div', { class: nErr ? 'note' : 'okbox' }, nErr ? `${nErr} error(s), ${nW} warning(s) — fix the errors before running.` : nW ? `No errors, ${nW} warning(s).` : 'No errors or warnings.'), chkList,
      h('div', { class: 'btns', style: { alignItems: 'center' } }, eigBtn, eig),
      h('div', { class: 'cols2' }, h('div', {}, h('h4', {}, 'Analysis model (after meshing)'), st, a.warnings.length ? h('div', { class: 'note' }, h('b', {}, 'Model warnings:'), h('ul', {}, ...a.warnings.map(w => h('li', {}, OS.Diag.linkify(M(), w))))) : h('div', { class: 'okbox' }, 'No model warnings.')),
      h('div', {}, h('h4', {}, 'Load resultant per pattern (incl. self-weight)'), tb))), null, '900px');
    return a;
  };
  OS.hashStr = (t) => { let h1 = 0x811c9dc5, h2 = 0x1505; for (let i = 0; i < t.length; i++) { const c = t.charCodeAt(i); h1 = Math.imul(h1 ^ c, 0x01000193); h2 = (Math.imul(h2, 33) + c) | 0; } return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0'); };
  OS.makePython = (m) => {
    const a = OS.buildAnalysis(m);
    // fingerprints for "resume a stopped run": the model without its load cases, and each case with the cases it starts from
    // (a finished case of an earlier run is reused only when both are unchanged)
    const strip = Object.assign({}, a, { cases: [], hash: undefined, warnings: [], settings: Object.assign({}, a.settings, { snapMB: 0, ckptMin: 0 }) }), mh = OS.hashStr(JSON.stringify(strip)), byN = {}; a.cases.forEach(c => { byN[c.name] = c; });
    const cdef = (c, seen = new Set()) => { if (!c || seen.has(c.name)) return ''; seen.add(c.name); const o = Object.assign({}, c); delete o.run; delete o.hash; return JSON.stringify(o) + cdef(byN[c.prev], seen); };
    a.hash = mh; a.cases.forEach(c => { c.hash = OS.hashStr(mh + cdef(c)); });
    const json = JSON.stringify(a).replace(/'''/g, "' ''");
    return { py: OS.RUNNER_PY.replace('__MODEL_JSON__', () => json), a };
  };
  D.runDialog = () => {
    const m = M(); let res;
    try { res = OS.makePython(m); } catch (e) { return D.open('Run Analysis', h('div', { class: 'note' }, 'Could not build the analysis model: ' + e.message)); }
    const fn = (m.name || 'model').replace(/[^\w\-]+/g, '_') + '.py';
    const cases = res.a.cases.filter(c => !(c.run === false || c.run === 'tidak')).map(c => c.name).join(', ');
    D.open('Run the Analysis with OpenSeesPy', h('div', {},
      h('div', { class: 'okbox' }, `Model ready: ${res.a.stats.nodes} nodes, ${res.a.stats.elements} elements, mass ${res.a.totalMass.toFixed(1)} t. Cases: ${cases || '(none)'}`),
      D.preRunBlock(m, res.a),
      h('h4', {}, 'Steps'),
      h('ol', {}, h('li', {}, 'Click ', h('b', {}, 'Download ' + fn), '. This file contains the model and all load cases.'), h('li', {}, 'Once only: install OpenSeesPy on your PC.'), h('li', {}, 'Run the script from the same folder.'), h('li', {}, 'Then come back here: ', h('b', {}, 'Import Results'), ' then select ', h('code', {}, fn.replace('.py', '_results.json')), '.')),
      h('div', { class: 'code' }, `pip install openseespy\npython ${fn}\n# selected cases only:\npython ${fn} --cases=MODAL,RSX`),
      h('div', { class: 'small muted', style: { marginTop: '6px' } }, 'A browser cannot run OpenSees directly, so the analysis runs in your local Python. Results are written to one JSON file. When opened from the Claude page the script is saved as .py.txt and still runs as is: python name.py.txt')),
      [btn('Check Model', () => D.checkModel()), btn('Copy script', () => D.copyText(res.py)), btn('Import Results…', () => { D.close(); A().importResults(); }), btn('Download ' + fn, () => { A().download(fn, res.py, 'text/x-python'); A().toast('Script downloaded'); }, 'pri')], '720px');
  };

  // errors found before the run (with the objects and Go to buttons) and the model warnings with linked object ids
  D.preRunBlock = (m, a) => {
    const err = OS.modelChecks(m, a).filter(c => c.level === 'error'), box = h('div');
    if (err.length) box.append(h('div', { class: 'note', style: { borderColor: '#c92a2a' } }, h('b', {}, `⛔ ${err.length} error(s) — the analysis will most likely stop. Fix them first:`),
      ...err.map(c => h('div', { style: { marginTop: '4px' } }, h('div', {}, c.msg), c.ids.length ? OS.Diag.objList(m, c.ids, 5) : null))));
    if (a.warnings.length) box.append(h('div', { class: 'note' }, h('b', {}, 'Warnings:'), ...a.warnings.map(w => h('div', {}, '⚠ ', OS.Diag.linkify(m, w)))));
    return box;
  };
  D.copyText = (t) => {
    const done = () => A().toast('Script copied. Paste it into a .py file on your PC');
    const fallback = () => { const ta = h('textarea', { style: { position: 'fixed', left: '-9999px' } }); ta.value = t; document.body.append(ta); ta.select(); try { document.execCommand('copy'); done(); } catch (e) { OS.say('Automatic copy is not available.'); } ta.remove(); };
    try { navigator.clipboard.writeText(t).then(done, fallback); } catch (e) { fallback(); }
  };
  D.help = () => { D._commitOnX = true; D.open('Quick Guide — OpenSees Studio ' + OS.APP_VERSION, h('div', { html: `<style>.qg h4{margin:12px 0 4px}.qg ol,.qg ul{margin:4px 0 4px 18px;padding:0}.qg li{margin:2px 0}.qg .box{background:#f1f6ff;border:1px solid #c9daf8;border-radius:6px;padding:6px 10px;margin:6px 0}.qg code{background:#eef1f5;padding:0 3px;border-radius:3px}</style>
<div class="qg">
<div class="box"><b>Workflow in one line:</b> Grids &amp; stories → <b>Materials</b> → <b>Sections</b> (→ <b>hinges</b>) → Draw / Assign → Loads → Load cases → <b>Run</b> → Post-processing / Dashboard / Excel.</div>

<h4>1 · Model geometry</h4>
<ol><li><b>File › New</b> (template) or <b>File › Open</b> an example (<code>Gedung10_…</code>, <code>Latihan_…</code>). Import of .e2k / .s2k text model files is in File › Import.</li>
<li><b>Grids &amp; stories</b>: grid coordinates and story heights. Work story by story with <b>Plan @ story</b> / <b>Elevation @ grid</b>.</li></ol>

<h4>2 · Materials (Define › Materials)</h4>
<ol><li>Add a <b>Concrete</b> (e.g. fc35) and a <b>Rebar</b> (e.g. BJTS420); choose the OpenSees model (Concrete02, Concrete04, ConcreteCM, Steel02 …).</li>
<li>Open <b>Parameter calculator</b>: type f′c (or choose the rebar grade), choose the rules (Ec 4700√f′c, ft, εc0 …) → <b>Generate parameters</b>. Every argument is filled and the formulas are listed.</li>
<li><b>Override</b>: tick a parameter to keep your own value (test data) on every re-generate. <b>Auto-generate</b> recomputes when f′c changes.</li>
<li>The plot shows the material curve; <b>Curve → Excel</b> exports it. OK keeps the changes, × / Cancel discards them.</li>
<div class="box"><b>Material vs Hinges, Springs, Gaps &amp; Dampers.</b> Both are OpenSees <code>uniaxialMaterial</code> (a 1D law). <b>Define › Material</b> = concrete/steel stress–strain in MPa for fibers, shells and elastic members (with unit conversion and confinement). <b>Define › Hinges, Springs, Gaps &amp; Dampers</b> = force–deformation laws in kN, m, rad, s, grouped by use: plastic hinge M–θ (IMK, Hysteretic, Pinching4 …), spring / link / isolator F–Δ (Elastic, BoucWen …), gap / contact (ElasticPPGap, ENT), damper (ViscousDamper), wrapper (MinMax).</div>

<h4>3 · Sections (Define › Frame Sections, Shell Sections)</h4>
<ol><li>Frame RC section: b, h, cover, bars, tie diameter and spacing, concrete and rebar material.</li>
<li><b>Behavior</b>: <i>Elastic</i> (cracked modifiers), <i>Fiber</i> (forceBeamColumn, confined core + cover + bars) or <i>Hinge</i> (elastic member + IMK springs at the ends).</li>
<li>Fiber: <b>Confinement model</b> = Factor K · <b>Mander (from ties)</b> · ConfinedConcrete01 · <b>FRP jacket</b> (thickness, Ef, εfu). The window shows f′cc, εcu and the OpenSees material of core and cover.</li>
<li>Walls: <b>MVLEM</b> (macro-fiber) or <b>ShellLayered</b> (ASDShellQ4 + ASDConcrete3D, boundary zones) — or ShellElastic.</li></ol>

<h4>4 · Plastic hinges (IMK) — all inside the frame section</h4>
<ol><li>Define › Frame Sections → the RC section → <b>Behavior = Hinge</b>. <b>Hinge properties = Automatic IMK from this section</b> (default).</li>
<li>Check ν = P/(Ag f′c) (beams 0, columns ≈ 0.1 by default), member length L (default: mean length of the members using the section), n = 10, θu. Tie spacing and legs are taken from the confinement fields of the same section.</li>
<li>The material <b>IMK_&lt;section&gt;</b> (IMKPeakOriented) is created and kept up to date automatically: My from moment–curvature, θp, θpc, Mc/My, λ from Haselton &amp; Deierlein (2008), Ke = (n+1)·6EI/L, EI modifier of the elastic member. You do <b>not</b> define it in Materials; it is regenerated at every Run.</li>
<li>Different axial load or length per floor → copy the section (K700-L1, K700-L6 …); each copy gets its own IMK.</li>
<li>Section tools (M–φ, bilinear, IMK table) only show the details; <i>Use these values as this section’s automatic hinge</i> copies ν, L, n, θu into the section.</li>
<li>Advanced: <b>Hinge properties = Choose a material</b> → a material from Define › Hinges, Springs, Gaps &amp; Dampers (category plastic hinge: IMK by direct input, Hysteretic, Pinching4 …), also for non-RC sections.</li></ol>

<h4>5 · Draw, assign, loads</h4>
<ul><li>Draw columns, beams, braces, slabs, walls, openings, links (easiest in Plan).</li>
<li><b>Stories</b> (toolbar): <i>One story</i> / <i>All stories</i> / <i>Similar stories</i> — drawing and clicking / box-selecting in Plan act on that set of stories. Similar stories are set in Define › Stories &amp; Grids (column <i>Similar to</i>).</li>
<li><b>Select</b> menu: Select ▸ / Deselect ▸ joints, supports, columns, beams, braces, floors, walls, links, by properties (object type × story × section × material × grid line × loaded pattern); Invert (Ctrl+K), Get Previous Selection (Ctrl+J), Clear (Ctrl+Q).</li>
<li><b>View</b> › Show Selected Objects Only (Shift+Ctrl+J), Make Selected Invisible, Invert Visibility, Show All Objects (Shift+Ctrl+A).</li>
<li>Assign: select objects → sections, releases, restraints, springs, loads, monitors.</li>
<li>Load patterns, mass source (Define), rigid diaphragms; ground motions in Functions (El Centro and Chi-Chi included).</li></ul>

<h4>6 · Load cases and Run</h4>
<ul><li>Cases: Linear static, <b>Modal</b> (number of modes ≥ 90 % mass), Response spectrum, Nonlinear static (gravity), <b>Pushover</b> (to collapse), <b>Time history</b> (NLTHA), <b>IDA</b>.</li>
<li><b>Run (F5)</b>: tick the cases to run in the Run window (All / None / Only nonlinear). The run bar shows progress, live response and convergence.</li>
<li><b>Analyze › Solver Settings</b>: constraints, system, test, algorithm, integrator (Newmark / HHT / Generalized-α), element iterations. Failed steps are sub-stepped automatically.</li>
<li><b>Analyze › Analysis Options › Computer</b>: parallel processes and threads for this PC (Auto = about the number of physical cores, max one per 2 GB RAM); max size of stored steps per case; how often a long pushover / time history saves its partial results.</li>
<li><b>Stopped run?</b> (Cancel, app closed, PC off, error) — the finished cases are saved after each case and long cases save partial results every 10 min. Open Run › the window shows the earlier run → <b>Resume</b>: the finished nonlinear cases are kept (only if model and case are unchanged) and only the rest is run. An interrupted case starts again from its beginning.</li></ul>

<h4>7 · Results</h4>
<ul><li><b>Post-processing</b>: choose the case; contours (displacement, stresses, N V M T), deformed shape, <b>mode shapes</b> (animated), crack / yield maps, plastic hinge states B/IO/LS/CP/C/E, damage, story charts.</li>
<li><b>Analyze › Modal Results</b>: T, f, ω, Γ, effective masses, mass participation and the mode where 90 % is reached; click a mode to see its shape.</li>
<li>Charts: + Add Chart; every chart has <b>Backbone</b>, <b>Excel</b>, CSV, PNG. <b>⤓ Export all data to Excel</b> for the whole case.</li>
<li><b>Response dashboard</b>: 3D + profiles + histories; style Studio or <b>Paper (clean)</b>; ⚙ per panel (title, labels, ranges, colours, legend); templates; PNG, MP4 (16:9, 9:16, 4:5, 1:1), Data → Excel.</li>
<li><b>Display › Show Tables</b> (Ctrl+T): tick the tables in the tree (model definition / analysis results), choose load patterns, load cases and combinations (combinations shown as MAX and MIN), optionally <i>Selection only</i> → OK. Tables: all model tables (stories, materials, sections, joints, frames, areas, loads, cases, mass per story, centre of mass, joint masses, quantities) and result tables (summary, periods, mass participation, base / joint reactions, joint displacements, story displacements, drifts, story shear, story stiffness &amp; soft story, torsional irregularity, frame forces, hinges, capacity curve, NLTHA peaks) — filter by case / story, Excel / CSV, or tick several tables → one Excel file.</li>
<li><b>File › Open Run Results</b>: every run with all its processes (state, files, log) — load the merged results again later.</li></ul>

<h4>Groups, piers, spandrels, section cuts</h4>
<ul><li><b>Define › Group Definitions</b>, <b>Assign › Assign Objects to Group</b>; groups are used by Select › By Properties and by section cuts.</li>
<li><b>Define › Pier / Spandrel Labels</b>, <b>Assign › Shell / Frame › Pier Label / Spandrel Label</b> (or <i>Automatic Pier Labels</i>, one per wall in plan). Pier forces P, V2, V3, T, M2, M3 at the top and bottom of every story; spandrel forces at the left / right end.</li>
<li><b>Define › Section Cuts</b>: group + plane (Z / X / Y) + side → resultant forces of the cut elements. Results in Show Tables (Pier forces, Spandrel forces, Section cut forces) for cases, combinations (MAX / MIN) and envelopes of nonlinear histories. Define them before running.</li></ul>
<h4>Design (checks)</h4>
<ul><li><b>Design › Concrete Frame Design</b> (ACI 318-19, special moment frames; identical to SNI 2847:2019): beams — As for M+ / M−, As,min, φMn, shear incl. capacity design Ve = ΣMpr/ln + Vg, Vc = 0 in the hinge zone, hoop spacing, torsion; columns — P–M–M by strain compatibility (φ from εt), φPn,max, moment magnification if P-Δ is off, Ve = 2Mpr/lu, ρ 1–6 %.</li>
<li><b>Design › Steel Frame Design</b> (AISC 360-16 LRFD; identical to SNI 1729:2020): local buckling classes, compression E3/E7 (Q), tension D2, flexure F2 (LTB, Lb = member length, Cb = 1), F3, F6–F8, shear G2, H1-1 with B1 (B2 = P-Δ in the analysis).</li>
<li>Combinations: Design › Select Design Combinations (the Load Cases / Combos chooser of Show Tables). Turn on P-Δ (Analysis Options) for sway frames: then B2 / sway magnification are in the analysis.</li>
<li><b>Options › Display Units</b> (Ctrl+U): kN-m, kN-mm, N-mm, kgf-cm, tonf-m for the tables and their exports.</li></ul>
<h4>Menus</h4><p>File · Edit · View · Define · Draw · Select · Assign · Analyze · Display · Design (checks: drift, soft story, torsion, strong column–weak beam, performance point) · Options · Help. Shortcuts: Ctrl+N/O/S, Shift+Ctrl+S save as, Ctrl+E interactive database, Ctrl+R replicate to stories, Ctrl+W display options, F3 full view, F4 undeformed, F5 run, F6 deformed / results, Ctrl+T tables, Ctrl+L model explorer, F1 this guide.</p>
<h4>Mouse</h4><p>Right-drag = orbit · middle-drag or Shift+right = pan · wheel = zoom · left-drag = box select (left→right inside, right→left crossing) · double-click = edit.</p>
<h4>Conventions</h4><p>Units kN–m–t–s; materials MPa, section dimensions mm. Compression negative inside OpenSees (entered positive in the dialogs). Frame local axes follow OpenSees: beams local 2 up, columns local 3 along global X.</p>
<p class="small muted">Values from codes and papers (SNI, ACI, ASCE 41, Haselton, Mander, Teng …) are starting values — check them against the source and your test data before design or assessment. Help › About shows the program and OpenSees versions.</p>
</div>
` }), [h('button', { class: 'btn pri', onclick: () => D.close() }, 'Close')], '780px'); };
  D.about = () => {
    const L = OS.Local || {}, oi = (L.info && L.info.opensees) || {}, R = A().R;
    const osv = oi.ok ? oi.version : (R && R.meta && R.meta.opensees) ? R.meta.opensees + ' (from the loaded results)' : 'not detected (open the desktop app)';
    const row = (k, v) => h('tr', {}, h('td', { style: { paddingRight: '14px' } }, h('b', {}, k)), h('td', {}, v));
    D._commitOnX = true;
    D.open('About OpenSees Studio', h('div', {},
      h('div', { style: { display: 'flex', gap: '14px', alignItems: 'center', marginBottom: '8px' } }, OS.LOGO_SVG ? h('div', { html: OS.LOGO_SVG, style: { width: '64px', height: '64px' } }) : null,
        h('div', {}, h('div', { style: { fontSize: '20px', fontWeight: 700 } }, 'OpenSees Studio ' + OS.APP_VERSION), h('div', { class: 'small muted' }, 'Pre / post-processor for OpenSees (OpenSeesPy)'))),
      h('table', { class: 't' }, row('Program version', OS.APP_VERSION), row('Build', OS.BUILD_ID || '-'), row('OpenSees engine', osv), row('Python interface', 'OpenSeesPy (bundled in the Windows exe)'),
        row('This computer', L.info ? `${L.info.cpu || '?'} logical processors · ${L.info.ram || '?'} GB RAM · Auto parallel = ${OS.autoParallel ? OS.autoParallel() : '?'}` : '—'),
        row('Working folder', (L.info && L.info.home) || '—')),
      h('p', {}, 'The model is converted into a stand-alone OpenSeesPy script (beam-columns, fiber sections, hinges, shells, MVLEM walls, links, bearings, rigid diaphragms), run locally, and the results are read back here.'),
      h('p', { class: 'small muted' }, 'Developed by Ir. Fillbert Hanselly Njoko, S.T., M.T., Dr. Asdam Tambusay and Prof. Priyo Suprobo, Smart and Resilient Infrastructure Laboratory, Institut Teknologi Sepuluh Nopember (ITS). OpenSees © The Regents of the University of California (PEER). For educational and research purposes; always verify results against hand calculations or other software before using them for design.')), null, '600px');
  };
})(window);
