/* OpenSees Studio — seismic design data and load-combination generator (roadmap I1 / I2).
   Structural systems with R, Ω0, Cd of SNI 1726:2019 Table 12 (identical to ASCE 7-16 Table 12.2-1) and the design rules the
   auto-design uses for each system (ACI 318-19 Ch. 18 / AISC 341-16).
   Combinations of SNI 1726:2019 §4.2.2 / §4.2.3 (= ASCE 7-16 §2.3.1, §2.4.1 with the seismic load effect of §12.4.2 and §12.4.3):
   strength (LRFD) 1–7, E = ρQE ± 0.2SDS·D (vertical effect folded into the dead-load factor), the overstrength set with Ω0QE,
   allowable-stress (service) combinations, orthogonal 100 % + 30 % (§7.5.3 / ASCE 7-16 §12.5.3–12.5.4).
   Static seismic and wind cases are taken with both signs; response-spectrum cases are already ± envelopes. */
(function (G) {
  const OS = G.OS;
  const CG = OS.ComboGen = {};
  // [key, English name, SNI name, material, R, Ω0, Cd, design rules for the auto-design]
  CG.systems = [
    ['RC-SMF', 'Special RC moment frame (SMF)', 'SRPMK beton', 'RC', 8, 3, 5.5, { rc: 'SMF' }],
    ['RC-IMF', 'Intermediate RC moment frame (IMF)', 'SRPMM beton', 'RC', 5, 3, 4.5, { rc: 'IMF' }],
    ['RC-OMF', 'Ordinary RC moment frame (OMF)', 'SRPMB beton', 'RC', 3, 3, 2.5, { rc: 'OMF' }],
    ['RC-SW-BF', 'Special RC shear walls, building frame system', 'Dinding geser beton khusus (sistem rangka gedung)', 'RC', 6, 2.5, 5, { rc: 'SMF' }],
    ['RC-DUAL', 'Dual: special RC moment frame + special RC shear walls', 'Sistem ganda: SRPMK + dinding geser beton khusus', 'RC', 7, 2.5, 5.5, { rc: 'SMF' }],
    ['S-SMF', 'Steel special moment frame (SMF)', 'SRPMK baja', 'Steel', 8, 3, 5.5, { steel: 'SMF' }],
    ['S-IMF', 'Steel intermediate moment frame (IMF)', 'SRPMM baja', 'Steel', 4.5, 3, 4, { steel: 'IMF' }],
    ['S-OMF', 'Steel ordinary moment frame (OMF)', 'SRPMB baja', 'Steel', 3.5, 3, 3, { steel: 'OMF' }],
    ['S-SCBF', 'Steel special concentrically braced frame (SCBF)', 'SRBKK', 'Steel', 6, 2, 5, { steel: 'SCBF' }],
    ['S-OCBF', 'Steel ordinary concentrically braced frame (OCBF)', 'SRBKB', 'Steel', 3.25, 2, 3.25, { steel: 'OCBF' }],
    ['S-EBF', 'Steel eccentrically braced frame (EBF)', 'SRBE', 'Steel', 8, 2, 4, { steel: 'EBF' }],
    ['S-BRBF', 'Buckling-restrained braced frame (BRBF)', 'Rangka bresing terkekang tekuk (SRBPMT)', 'Steel', 8, 2.5, 5, { steel: 'BRBF' }],
    ['custom', 'Other / enter R, Ω0, Cd', 'Lainnya', '', 0, 0, 0, {}],
  ];
  CG.system = (key) => CG.systems.find(s => s[0] === key);
  CG.defaults = () => ({ system: 'RC-SMF', R: 8, Omega0: 3, Cd: 5.5, Ie: 1.0, rho: 1.0, SDS: 0.8, SD1: 0.5, fL: 1.0, orth: true, strength: true, overstrength: true, service: false, envelope: true, setRS: true, prefix: '' });

  // case roles from the load patterns of linear static cases (all patterns of one type) and the response-spectrum cases
  CG.roles = (m) => {
    const pt = {}; (m.patterns || []).forEach(p => { pt[p.name] = p.type; });
    const r = { D: [], L: [], Lr: [], W: [], EX: [], EY: [] };
    (m.cases || []).forEach(c => {
      if (c.type === 'ResponseSpectrum') { (c.dir === 'Y' ? r.EY : r.EX).push(c.name); return; }
      if (c.type !== 'LinearStatic') return;
      const ty = [...new Set((c.loads || []).map(l => pt[l.pat]))]; if (ty.length !== 1) return;
      const t = ty[0];
      if (t === 'Dead' || t === 'SuperDead') r.D.push(c.name); else if (t === 'Live') r.L.push(c.name); else if (t === 'RoofLive') r.Lr.push(c.name);
      else if (t === 'Wind') r.W.push(c.name);
      else if (t === 'Quake') { const nm = c.name.toUpperCase(), lp = (c.loads || []).map(l => (l.pat || '').toUpperCase()).join(' '); ((/Y/.test(nm.replace(/^E?Q?/, '')) || /EQY|EY/.test(lp)) ? r.EY : r.EX).push(c.name); }
    });
    return r;
  };
  const isRS = (m, n) => ((m.cases || []).find(c => c.name === n) || {}).type === 'ResponseSpectrum';

  // seismic terms QE: list of [{case, factor}] with orthogonal 100/30 and both signs for static cases
  CG.quakeTerms = (m, r, orth) => {
    const ex = r.EX[0], ey = r.EY[0], out = [];
    const sg = (n) => isRS(m, n) ? [1] : [1, -1];
    if (orth && ex && ey) {
      for (const [a, b, fa, fb] of [[ex, ey, 1, 0.3], [ey, ex, 1, 0.3]]) for (const s1 of sg(a)) for (const s2 of sg(b)) out.push({ tag: `${s1 < 0 ? '−' : ''}${a === ex ? 'EX' : 'EY'}${s2 < 0 ? '−' : '+'}0.3${b === ex ? 'EX' : 'EY'}`, items: [[a, s1 * fa], [b, s2 * fb]] });
    } else {
      for (const e of [ex, ey].filter(Boolean)) for (const s of sg(e)) out.push({ tag: `${s < 0 ? '−' : ''}${e === ex ? 'EX' : 'EY'}`, items: [[e, s]] });
    }
    return out;
  };

  // all combinations for the options o (see CG.defaults) and the roles r (see CG.roles)
  CG.generate = (m, o, r) => {
    o = Object.assign(CG.defaults(), o); r = r || CG.roles(m);
    const out = [], P = o.prefix || '', ev = 0.2 * o.SDS, fx = (v) => +(+v).toFixed(4);
    const mk = (name, d, extra) => { const items = []; r.D.forEach(c => items.push({ c, sf: fx(d) })); (extra || []).forEach(([c, sf]) => { if (c && sf) items.push({ c, sf: fx(sf) }); }); out.push({ name: P + name, type: 'Linear', items, gen: true }); return out[out.length - 1]; };
    const many = (cases, f) => [].concat(...cases.map(c => [[c, f]]));
    const L = (f) => many(r.L, f), Lr = (f) => many(r.Lr, f);
    const wind = [].concat(...r.W.map(w => isRS(m, w) ? [[w, 1]] : [[w, 1], [w, -1]]));
    const Q = CG.quakeTerms(m, r, o.orth);
    const groups = { strength: [], overstrength: [], service: [] };
    if (o.strength) {
      groups.strength.push(mk('1.4D', 1.4));
      groups.strength.push(mk(r.Lr.length ? '1.2D+1.6L+0.5Lr' : '1.2D+1.6L', 1.2, [...L(1.6), ...Lr(0.5)]));
      if (r.Lr.length) groups.strength.push(mk('1.2D+1.6Lr+1.0L', 1.2, [...Lr(1.6), ...L(1.0)]));
      wind.forEach(([w, s]) => {
        const t = `${s < 0 ? '−' : ''}${w}`;
        if (r.Lr.length) groups.strength.push(mk(`1.2D+1.6Lr+0.5${t}`, 1.2, [...Lr(1.6), [w, 0.5 * s]]));
        groups.strength.push(mk(`1.2D+1.0${t}+1.0L${r.Lr.length ? '+0.5Lr' : ''}`, 1.2, [[w, s], ...L(1.0), ...Lr(0.5)]));
        groups.strength.push(mk(`0.9D+1.0${t}`, 0.9, [[w, s]]));
      });
      Q.forEach(q => {
        groups.strength.push(mk(`(1.2+0.2SDS)D+ρ(${q.tag})+${o.fL}L`, 1.2 + ev, [...q.items.map(([c, f]) => [c, o.rho * f]), ...L(o.fL)]));
        groups.strength.push(mk(`(0.9−0.2SDS)D+ρ(${q.tag})`, 0.9 - ev, q.items.map(([c, f]) => [c, o.rho * f])));
      });
    }
    if (o.overstrength && Q.length) Q.forEach(q => {
      groups.overstrength.push(mk(`Ω0: (1.2+0.2SDS)D+Ω0(${q.tag})+${o.fL}L`, 1.2 + ev, [...q.items.map(([c, f]) => [c, o.Omega0 * f]), ...L(o.fL)]));
      groups.overstrength.push(mk(`Ω0: (0.9−0.2SDS)D+Ω0(${q.tag})`, 0.9 - ev, q.items.map(([c, f]) => [c, o.Omega0 * f])));
    });
    if (o.service) {
      groups.service.push(mk('S: D', 1.0)); groups.service.push(mk('S: D+L', 1.0, L(1)));
      if (r.Lr.length) groups.service.push(mk('S: D+0.75L+0.75Lr', 1.0, [...L(0.75), ...Lr(0.75)]));
      wind.forEach(([w, s]) => { const t = `${s < 0 ? '−' : ''}${w}`; groups.service.push(mk(`S: D+0.6${t}`, 1.0, [[w, 0.6 * s]])); groups.service.push(mk(`S: D+0.75L+0.75(0.6${t})${r.Lr.length ? '+0.75Lr' : ''}`, 1.0, [...L(0.75), [w, 0.45 * s], ...Lr(0.75)])); groups.service.push(mk(`S: 0.6D+0.6${t}`, 0.6, [[w, 0.6 * s]])); });
      Q.forEach(q => {
        groups.service.push(mk(`S: (1.0+0.14SDS)D+0.7ρ(${q.tag})`, 1.0 + 0.14 * o.SDS, q.items.map(([c, f]) => [c, 0.7 * o.rho * f])));
        groups.service.push(mk(`S: (1.0+0.105SDS)D+0.525ρ(${q.tag})+0.75L${r.Lr.length ? '+0.75Lr' : ''}`, 1.0 + 0.105 * o.SDS, [...q.items.map(([c, f]) => [c, 0.525 * o.rho * f]), ...L(0.75), ...Lr(0.75)]));
        groups.service.push(mk(`S: (0.6−0.14SDS)D+0.7ρ(${q.tag})`, 0.6 - 0.14 * o.SDS, q.items.map(([c, f]) => [c, 0.7 * o.rho * f])));
      });
    }
    groups.overstrength.forEach(c => { c.set = 'overstrength'; }); groups.service.forEach(c => { c.set = 'service'; }); groups.strength.forEach(c => { c.set = 'strength'; });
    if (o.envelope) {
      if (groups.strength.length) out.push({ name: P + 'ENV-STRENGTH', type: 'Envelope', items: groups.strength.map(c => ({ c: c.name, sf: 1 })), gen: true });
      if (groups.overstrength.length) out.push({ name: P + 'ENV-OMEGA0', type: 'Envelope', items: groups.overstrength.map(c => ({ c: c.name, sf: 1 })), gen: true, set: 'overstrength' });
      if (groups.service.length) out.push({ name: P + 'ENV-SERVICE', type: 'Envelope', items: groups.service.map(c => ({ c: c.name, sf: 1 })), gen: true, set: 'service' });
    }
    return { combos: out, groups, roles: r };
  };

  // store the seismic data, set RS scale (g·Ie/R: the runner multiplies the spectrum in g by G·scale), drift check Cd / Ie / ρ, and the combinations
  CG.apply = (m, o, r, replace) => {
    o = Object.assign(CG.defaults(), o);
    const res = CG.generate(m, o, r);
    m.settings = m.settings || {};
    m.settings.seismic = { system: o.system, R: o.R, Omega0: o.Omega0, Cd: o.Cd, Ie: o.Ie, rho: o.rho, SDS: o.SDS, SD1: o.SD1, fL: o.fL };
    Object.assign(m.settings, { driftCd: o.Cd, driftIe: o.Ie, driftRho: o.rho });
    if (o.setRS && o.R > 0) (m.cases || []).forEach(c => { if (c.type === 'ResponseSpectrum') c.scale = +(o.Ie / o.R).toFixed(6); });
    const names = new Set(res.combos.map(c => c.name));
    m.combos = (m.combos || []).filter(c => !names.has(c.name) && !(replace && c.gen)).concat(res.combos);
    return res;
  };

  CG.dialog = () => {
    const h = OS.h, D = OS.Dlg, App = OS.App, m = App.M;
    const rs = (m.functions || []).find(f => f.type === 'RS') || {}, prev = (m.settings || {}).seismic || {};
    const o = Object.assign(CG.defaults(), { SDS: +rs.SDS || 0.8, SD1: +rs.SD1 || 0.5 }, prev), r = CG.roles(m);
    const caseNames = (m.cases || []).filter(c => ['LinearStatic', 'ResponseSpectrum'].includes(c.type)).map(c => c.name);
    const prevBox = h('div', { style: { maxHeight: '28vh', overflow: 'auto' } }), cnt = h('div', { class: 'small muted' });
    const preview = () => { const res = CG.generate(m, o, r); prevBox.innerHTML = '';
      const tb = h('table', { class: 't', style: { fontSize: '11.5px' } }, h('tr', {}, h('th', {}, 'Combination'), h('th', {}, 'Type'), h('th', {}, 'Cases × factors')));
      res.combos.forEach(c => tb.append(h('tr', {}, h('td', { class: 'l' }, c.name), h('td', {}, c.type), h('td', { class: 'l' }, c.type === 'Envelope' ? `${c.items.length} combinations` : c.items.map(i => `${i.sf}·${i.c}`).join(' + ')))));
      prevBox.append(tb); cnt.textContent = `${res.combos.length} combinations (${res.groups.strength.length} strength, ${res.groups.overstrength.length} with Ω0, ${res.groups.service.length} service)`; };
    const num = (k, lab, unit) => h('label', { class: 'cgf' }, lab, h('input', { type: 'number', step: 'any', value: o[k], style: { width: '80px' }, oninput: e => { o[k] = +e.target.value; preview(); } }), unit ? h('span', { class: 'small muted' }, unit) : '');
    const chk = (k, lab) => h('label', { class: 'cgf' }, h('input', { type: 'checkbox', checked: !!o[k], onchange: e => { o[k] = e.target.checked; preview(); } }), lab);
    const pick = (role, lab) => { const box = h('span', {}); caseNames.forEach(n => box.append(h('label', { style: { marginRight: '8px' } }, h('input', { type: 'checkbox', checked: r[role].includes(n), onchange: e => { r[role] = e.target.checked ? r[role].concat(n) : r[role].filter(x => x !== n); preview(); } }), n)));
      return h('div', { style: { margin: '2px 0' } }, h('b', { style: { display: 'inline-block', width: '170px' } }, lab), box); };
    const inputs = {};
    const sysSel = h('select', { onchange: e => { o.system = e.target.value; const s = CG.system(o.system); if (s && s[4]) { o.R = s[4]; o.Omega0 = s[5]; o.Cd = s[6]; ['R', 'Omega0', 'Cd'].forEach(k => { inputs[k].querySelector('input').value = o[k]; }); } preview(); } },
      ...CG.systems.map(s => h('option', { value: s[0], selected: s[0] === o.system }, s[0] === 'custom' ? s[1] : `${s[1]} — ${s[2]} (R ${s[4]}, Ω0 ${s[5]}, Cd ${s[6]})`)));
    ['R', 'Omega0', 'Cd'].forEach(k => { inputs[k] = num(k, { R: 'R', Omega0: 'Ω0', Cd: 'Cd' }[k]); });
    const style = h('style', {}, '.cgf{display:inline-flex;gap:4px;align-items:center;margin:2px 12px 2px 0}');
    D.open('Seismic Design Data & Load Combinations (SNI 1726:2019 / ASCE 7-16)', h('div', {}, style,
      h('div', {}, h('b', {}, 'Structural system '), sysSel),
      h('div', {}, inputs.R, inputs.Omega0, inputs.Cd, num('Ie', 'Ie'), num('rho', 'ρ (1.0 or 1.3)'), num('SDS', 'SDS', 'g'), num('SD1', 'SD1', 'g'), num('fL', 'L factor in seismic combos (1.0, or 0.5 §2.3.6 exc.)')),
      h('div', {}, chk('strength', 'Strength (LRFD) 1–7'), chk('overstrength', 'Overstrength Ω0 set'), chk('service', 'Service / ASD set'), chk('orth', 'Orthogonal 100 % + 30 %'), chk('envelope', 'Envelopes'), chk('setRS', 'Set RS case scale = Ie/R'),
        h('label', { class: 'cgf' }, 'Name prefix', h('input', { value: o.prefix, style: { width: '60px' }, oninput: e => { o.prefix = e.target.value; preview(); } }))),
      h('h4', {}, 'Load cases by role'), pick('D', 'Dead D (incl. SIDL)'), pick('L', 'Live L'), pick('Lr', 'Roof live Lr'), pick('W', 'Wind W'), pick('EX', 'Earthquake X (QE)'), pick('EY', 'Earthquake Y (QE)'),
      cnt, prevBox,
      h('div', { class: 'note' }, 'SNI 1726:2019 §4.2.2 / ASCE 7-16 §2.3.1 with E = ρQE ± 0.2SDS·D (§12.4.2): (1.2 + 0.2SDS)D + ρQE + L and (0.9 − 0.2SDS)D + ρQE; overstrength (§12.4.3): Ω0QE in place of ρQE — for collectors, columns under discontinuous walls, brace connections etc. ' +
        'Service (ASD, §4.2.3 / §2.4.1, §12.4.2.3): (1.0 + 0.14SDS)D + 0.7ρQE, (1.0 + 0.105SDS)D + 0.525ρQE + 0.75L + 0.75Lr, (0.6 − 0.14SDS)D + 0.7ρQE, and the wind / gravity ones. Orthogonal effects 100 % + 30 % (§7.5.3, §12.5.3). ' +
        'Static earthquake and wind cases are used with both signs; response-spectrum cases are already ± envelopes. R, Ω0, Cd from SNI 1726:2019 Table 12 (= ASCE 7-16 Table 12.2-1); check height limits and the seismic design category yourself. ' +
        'Apply also sets the drift check (Cd, Ie, ρ) and, if ticked, the RS case scale Ie/R; the auto-design uses the chosen system (SMF / IMF / OMF, SCBF / OCBF / EBF / BRBF).')),
      [h('button', { class: 'btn', onclick: () => D.close() }, 'Cancel'),
        h('button', { class: 'btn pri', onclick: () => { App.snapshot && App.snapshot(); const res = CG.apply(m, o, r, true); D.close(); App.refreshAll && App.refreshAll(); App.toast && App.toast(`${res.combos.length} combinations created; seismic data stored (R ${o.R}, Ω0 ${o.Omega0}, Cd ${o.Cd}, Ie ${o.Ie}, ρ ${o.rho})`); } }, 'Create combinations')], '1100px');
    preview();
  };
})(typeof window !== 'undefined' ? window : globalThis);
