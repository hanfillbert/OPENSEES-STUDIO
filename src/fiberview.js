/* OpenSees Studio — Fiber section viewer (post-processing): strain of every fiber of a fiber section at one integration
   point and one stored step, neutral axis, and the fiber states (concrete cracked / crushed, rebar yielded).
   The runner stores per integration point the strains at the four section faces (from the section deformation
   ε0, κz, κy: ε(y, z) = ε0 − y·κz + z·κy); the plane-section strain field is rebuilt from them here.
   Units: strain (–), lengths m, stresses kN/m² internally, shown in MPa. Tension positive, compression negative. */
(function (G) {
  const OS = G.OS, h = OS.h;
  const FV = OS.FiberView = {};
  const LOB = { 2: [0, 1], 3: [0, 0.5, 1], 4: [0, 0.2764, 0.7236, 1], 5: [0, 0.1727, 0.5, 0.8273, 1], 6: [0, 0.1175, 0.3574, 0.6426, 0.8825, 1], 7: [0, 0.0849, 0.2656, 0.5, 0.7344, 0.9151, 1] };

  // face strains [ε(+y), ε(−y), ε(+z), ε(−z)] → section deformation (ε0, κz, κy)
  FV.deformation = (f, hy, bz) => ({ e0: (f[0] + f[1]) / 2, kz: hy > 0 ? (f[1] - f[0]) / (2 * hy) : 0, ky: bz > 0 ? (f[2] - f[3]) / (2 * bz) : 0 });
  FV.strainAt = (d, y, z) => d.e0 - y * d.kz + z * d.ky;
  // fiber states from the strain (material limits of the section, see secPost)
  FV.state = (sp, eps, bar) => {
    if (bar) { const ey = sp.fy && sp.Es ? sp.fy / sp.Es : 0.0021; return Math.abs(eps) >= ey ? (eps > 0 ? 'yield (tension)' : 'yield (compression)') : 'elastic'; }
    const ecr = sp.ft && sp.E ? sp.ft / sp.E : 1e-4, ecu = sp.ecu || 0.0035;
    return eps <= -ecu ? 'crushed' : eps <= -0.002 ? 'beyond peak' : eps >= ecr ? 'cracked' : 'uncracked';
  };
  // backbone stress estimate (no load history): concrete Hognestad parabola to εc0 = 0.002, linear to 0.2f′c at εcu,
  // tension linear to ft then 0; steel elastic–perfectly plastic. Shown only as an estimate.
  FV.stress = (sp, eps, bar) => {
    if (bar) { const fy = sp.fy || 420000, Es = sp.Es || 2e8; return Math.max(-fy, Math.min(fy, Es * eps)); }
    const fc = sp.fc || 30000, E = sp.E || 4700 * Math.sqrt(fc / 1000) * 1000, ft = sp.ft || 0, ecu = sp.ecu || 0.0035, e0 = 0.002;
    if (eps >= 0) return eps * E <= ft ? eps * E : 0;
    const e = -eps; if (e <= e0) return -fc * (2 * e / e0 - (e / e0) ** 2);
    if (e <= ecu) return -fc * (1 - 0.8 * (e - e0) / Math.max(1e-9, ecu - e0)); return -0.2 * fc;
  };
  // neutral axis (ε = 0) as a segment clipped to the section box (y in ±hy, z in ±bz)
  FV.neutralAxis = (d, hy, bz) => {
    const pts = [], add = (y, z) => { if (Math.abs(y) <= hy + 1e-12 && Math.abs(z) <= bz + 1e-12) pts.push([y, z]); };
    if (Math.abs(d.kz) > 1e-14) [-bz, bz].forEach(z => add((d.e0 + z * d.ky) / d.kz, z));
    if (Math.abs(d.ky) > 1e-14) [-hy, hy].forEach(y => add(y, (y * d.kz - d.e0) / d.ky));
    return pts.length >= 2 ? [pts[0], pts[pts.length - 1]] : null;
  };
  const color = (t) => { // t in [-1, 1]: blue (compression) → white → red (tension)
    const a = Math.min(1, Math.abs(t)); return t < 0 ? `rgb(${Math.round(255 * (1 - a))},${Math.round(255 * (1 - 0.6 * a))},255)` : `rgb(255,${Math.round(255 * (1 - 0.75 * a))},${Math.round(255 * (1 - a))})`; };

  FV.open = (P, fr) => {
    const D = OS.Dlg, r = P.cur(), sp = P.sp[fr.sec] || {}, np = P.fnp[fr.tag] || sp.np || 5, hy = sp.hy || 0.2, bz = sp.bz || 0.2, round = !!sp.round;
    const snaps = (r && r.snaps) || [];
    const st = { ip: 1, step: Math.max(0, Math.min(P.st.step >= 0 ? P.st.step : snaps.length - 1, snaps.length - 1)) };
    const faces = (k) => { const s = snaps[k]; if (s && s.fib) { const o = P.fibOff.get(fr.tag); if (o == null) return null; return s.fib.slice(o + 6 * (st.ip - 1), o + 6 * (st.ip - 1) + 4); }
      const fb = P.data() && P.data().fib.get(fr.tag); return fb ? fb.slice(6 * (st.ip - 1), 6 * (st.ip - 1) + 4) : null; };
    const W = 420, Hc = 420, cv = h('canvas', { width: W, height: Hc, style: { border: '1px solid #ccd', background: '#fff' } });
    const info = h('div', { class: 'small' }), tbl = h('div');
    const draw = () => {
      const f = faces(st.step), ctx = cv.getContext('2d'); ctx.clearRect(0, 0, W, Hc);
      if (!f) { info.textContent = 'No fiber results for this element (fiber elements store them; run a case with stored steps).'; return; }
      const d = FV.deformation(f, hy, bz), sc = 0.8 * Math.min(W / (2 * bz), Hc / (2 * hy)), X = (z) => W / 2 + z * sc, Y = (y) => Hc / 2 - y * sc;
      const n = 40, ey = sp.fy && sp.Es ? sp.fy / sp.Es : 0.0021, ref = Math.max(ey, sp.ecu || 0.0035);
      const cnt = { uncracked: 0, cracked: 0, 'beyond peak': 0, crushed: 0 }; let emin = 1, emax = -1;
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
        const z = -bz + (j + 0.5) * 2 * bz / n, y = -hy + (i + 0.5) * 2 * hy / n; if (round && Math.hypot(y / hy, z / bz) > 1) continue;
        const e = FV.strainAt(d, y, z); emin = Math.min(emin, e); emax = Math.max(emax, e); cnt[FV.state(sp, e, false)]++;
        ctx.fillStyle = color(e / ref); ctx.fillRect(X(z - bz / n), Y(y + hy / n), 2 * bz / n * sc + 0.5, 2 * hy / n * sc + 0.5); }
      ctx.strokeStyle = '#333'; ctx.lineWidth = 1.5; ctx.beginPath(); if (round) ctx.ellipse(X(0), Y(0), bz * sc, hy * sc, 0, 0, 2 * Math.PI); else ctx.rect(X(-bz), Y(hy), 2 * bz * sc, 2 * hy * sc); ctx.stroke();
      const bars = (sp.bars || []).map(([y, z]) => { const e = FV.strainAt(d, y, z), s = FV.state(sp, e, true); return { y, z, e, s }; });
      bars.forEach(b => { ctx.beginPath(); ctx.arc(X(b.z), Y(b.y), 5, 0, 2 * Math.PI); ctx.fillStyle = b.s === 'elastic' ? '#444' : '#e0a000'; ctx.fill(); ctx.strokeStyle = '#000'; ctx.lineWidth = 1; ctx.stroke(); });
      const na = FV.neutralAxis(d, hy, bz); if (na) { ctx.setLineDash([6, 4]); ctx.strokeStyle = '#0a0'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(X(na[0][1]), Y(na[0][0])); ctx.lineTo(X(na[1][1]), Y(na[1][0])); ctx.stroke(); ctx.setLineDash([]); }
      ctx.fillStyle = '#333'; ctx.font = '12px sans-serif'; ctx.fillText('+y', X(0) + 4, Y(hy) - 6); ctx.fillText('+z', X(bz) + 4, Y(0) + 4);
      const ny = bars.filter(b => b.s !== 'elastic').length, s = snaps[st.step], xs = (LOB[np] || [])[st.ip - 1];
      info.innerHTML = ''; info.append(
        h('div', {}, `Step ${s ? s.step : '—'}${s && r.mon ? ` · ${r.mon.xname} = ${OS.fmt(s.x)}` : ''} · integration point ${st.ip} of ${np}${xs != null ? ` (x/L = ${xs})` : ''}`),
        h('div', {}, `ε0 = ${(d.e0 * 1000).toFixed(3)} ‰ · κz = ${d.kz.toExponential(3)} 1/m · κy = ${d.ky.toExponential(3)} 1/m`),
        h('div', {}, `Concrete strain ${(emin * 1000).toFixed(3)} ‰ … ${(emax * 1000).toFixed(3)} ‰ · rebars yielded: ${ny} of ${bars.length} (εy = ${(ey * 1000).toFixed(2)} ‰)`),
        h('div', {}, `Concrete area: uncracked ${pc(cnt.uncracked)} · cracked ${pc(cnt.cracked)} · beyond peak (ε < −2 ‰) ${pc(cnt['beyond peak'])} · crushed (ε ≤ −${((sp.ecu || 0.0035) * 1000).toFixed(1)} ‰) ${pc(cnt.crushed)}`),
        h('div', { class: 'muted' }, 'Element forces in OpenSees come from the real cyclic fiber materials; the stresses listed here are only a backbone estimate.'));
      function pc(k) { const t = cnt.uncracked + cnt.cracked + cnt['beyond peak'] + cnt.crushed; return t ? (100 * k / t).toFixed(0) + ' %' : '—'; }
      tbl.innerHTML = ''; if (bars.length) { const tb = h('table', { class: 't', style: { fontSize: '11px' } }, h('tr', {}, ...['Bar', 'y (m)', 'z (m)', 'ε (‰)', 'σ est. (MPa)', 'State'].map(t => h('th', {}, t))));
        bars.forEach((b, k) => tb.append(h('tr', {}, h('td', {}, String(k + 1)), h('td', {}, b.y.toFixed(3)), h('td', {}, b.z.toFixed(3)), h('td', {}, (b.e * 1000).toFixed(3)), h('td', {}, (FV.stress(sp, b.e, true) / 1000).toFixed(0)), h('td', {}, b.s))));
        tbl.append(h('div', { style: { maxHeight: '180px', overflow: 'auto' } }, tb)); }
    };
    const ipSel = h('select', { onchange: (e) => { st.ip = +e.target.value; draw(); } }, ...Array.from({ length: np }, (_, k) => h('option', { value: k + 1, selected: k === 0 }, `IP ${k + 1}${k === 0 ? ' (end i)' : k === np - 1 ? ' (end j)' : ''}`)));
    const stepIn = snaps.length > 1 ? h('input', { type: 'range', min: 0, max: snaps.length - 1, value: st.step, style: { width: '260px' }, oninput: (e) => { st.step = +e.target.value; draw(); } }) : null;
    const legend = h('div', { class: 'small' }, h('span', { style: { background: color(-1), padding: '0 6px' } }, 'compression'), ' ', h('span', { style: { background: color(1), padding: '0 6px' } }, 'tension'),
      ` (colour full at ±${(Math.max(sp.fy && sp.Es ? sp.fy / sp.Es : 0.0021, sp.ecu || 0.0035) * 1000).toFixed(1)} ‰) · `, h('span', { style: { color: '#0a0' } }, '- - neutral axis'), ' · ● rebar (', h('span', { style: { color: '#e0a000' } }, 'yellow = yielded'), ')');
    D.open(`Fiber section viewer — element e${fr.tag} · ${fr.sec}`, h('div', {},
      h('div', { class: 'btns', style: { alignItems: 'center', gap: '8px' } }, ipSel, stepIn ? h('span', { class: 'small' }, 'Step') : null, stepIn),
      h('div', { style: { display: 'grid', gridTemplateColumns: `${W + 10}px 1fr`, gap: '10px' } }, h('div', {}, cv, legend), h('div', {}, info, tbl)),
      h('div', { class: 'note' }, 'Strains from the section deformation recorded by OpenSees at each integration point (plane sections: ε = ε0 − y·κz + z·κy; local y, z of the element). States: concrete cracked at ε ≥ ft/Ec, beyond peak at ε < −0.002, crushed at ε ≤ −εcu; rebar yielded at |ε| ≥ fy/Es. Stresses are a backbone estimate (no unloading history).')),
      [h('button', { class: 'btn pri', onclick: () => D.close() }, 'Close')], '960px');
    draw();
  };
})(window);
