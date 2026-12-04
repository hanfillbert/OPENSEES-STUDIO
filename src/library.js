/* OpenSees Studio — E3: example library. Examples grouped by category, each with what it shows, what to run and what to look
   at; validation entries carry their reference (closed form or test). Models are generated in the app or read from the contoh
   folder shipped with the desktop app (File › Example Library). */
(function (G) {
  const OS = G.OS, h = OS.h;
  const LB = OS.Library = {};
  LB.CATS = ['Learning', 'Buildings', 'Walls', 'Validation', 'Import'];
  const bench = id => () => OS.Bench.list.find(b => b.id === id).make();
  const benchRef = id => () => { const b = OS.Bench.list.find(x => x.id === id), M = b.make(); return `${b.ref} = ${(+b.exact(M)).toPrecision(5)} (${b.quantity})`; };
  LB.list = [
    { cat: 'Learning', title: '4-story RC building with a core (template)', gen: () => OS.templateModel({ nx: 3, ny: 3, ns: 4, walls: 'core', name: 'Example-4-Story-Building' }),
      desc: 'Grid 3 × 3 bays of 6 m, slabs, core walls, SIDL and live loads, modal / response-spectrum / pushover / time-history cases.', run: 'Analyze › Run (F5), then Display › Modal Results and Story Response.' },
    { cat: 'Learning', title: '5-story building from the wizard (SNI loads and seismic data)', gen: () => OS.BuildWiz.build({ name: 'Wizard-5-Story' }).M,
      desc: 'Made by File › New Building Wizard: office live load, roof live load, SDS / SD1 from SS = 0.8 g, S1 = 0.35 g, site class SD, SNI combinations.', run: 'Run the linear cases, then Design › Auto-Design and the Word report.' },
    { cat: 'Learning', title: 'Concrete material exercise — pushover of one frame', file: 'Latihan_MaterialBeton_Pushover.oss.json',
      desc: 'One-bay 3D frame with a slab to try concrete and rebar models (Define › Materials) and see their effect on the pushover curve.', run: 'Change the concrete model, run PUSH-X, compare the curves (Charts › + Pushover).' },
    { cat: 'Learning', title: '3D frame with a shear wall — nonlinear time history', file: 'Latihan_Portal3D_ShearWall_NLTHA.oss.json',
      desc: 'Moment frame with one shear wall, gravity first (GRAV-NL), then NLTHA-X.', run: 'Run, then Display › Story Response Plots and the step animation.' },
    { cat: 'Buildings', title: '5-story frame — fiber elements, pushover and NLTHA', file: 'Rangka5_Fiber_Pushover_NLTHA.oss.json',
      desc: 'forceBeamColumn with fiber sections; pushover and two records (El Centro 1940 NS, Chi-Chi 1999 CHY004-W).', run: 'Run PUSH-X and the NLTHA cases; look at drift, hinges and the damage heatmap.' },
    { cat: 'Buildings', title: '5-story frame — automatic IMK plastic hinges, pushover to CP', file: 'Rangka5_SendiPlastis_IMKotomatis_PushoverSampaiCP.oss.json',
      desc: 'Lumped plastic hinges with IMK parameters computed from each section (Haselton & Deierlein 2008), pushed until hinges reach CP.', run: 'Run PUSH-X; Display › Hinge Results; Design › ASCE 41 Assessment.' },
    { cat: 'Buildings', title: '10-story frame without walls — plastic hinges', file: 'Gedung10_RangkaTanpaDinding_SendiPlastis_ElCentro.oss.json',
      desc: 'Bare moment frame of the 10-story set (reference case for the four variants with walls).', run: 'Run and compare with the variants with walls: period, drift, base shear.' },
    { cat: 'Walls', title: '10-story frame + walls — plastic hinges', file: 'Gedung10_SendiPlastis_ElCentro.oss.json', desc: 'Lumped IMK hinges in the frame, walls as frame / boundary members.', run: 'Compare with the fiber version and with the shell-wall versions.' },
    { cat: 'Walls', title: '10-story frame + walls — fiber', file: 'Gedung10_Fiber_ElCentro.oss.json', desc: 'Fiber frame members; wall-edge columns with fiber sections so their axial force can yield.', run: 'Pushover PUSH-COLLAPSE-X and the two records.' },
    { cat: 'Walls', title: '10-story frame + shell walls — plastic hinges', file: 'Gedung10_SendiPlastis_DindingShell_ElCentro.oss.json', desc: 'Walls as nonlinear layered shells (ASDConcrete3D, IMPL-EX integration), frame with lumped hinges.', run: 'Look at shell cracking / rebar yield contours (Display › Damage levels).' },
    { cat: 'Walls', title: '10-story frame + shell walls — fiber', file: 'Gedung10_Fiber_DindingShell_ElCentro.oss.json', desc: 'Walls as nonlinear layered shells, frame with fiber members.', run: 'Compare the wall strains and the story drifts with the hinge version.' },
    { cat: 'Validation', title: 'Noh et al. (2017) — Exp. 1, Stylianidis FBN bare frame', file: 'Noh2017_Exp1_FBN_bare.oss.json',
      desc: 'One-bay RC frame tested cyclically (1:3 scale); fiber model as "Model 1" of the paper. Clear cover assumed (not given).', run: 'Run PUSH-MONO / PUSH-CYCLIC; Display › Compare with Experiment.', ref: () => 'Noh, Bhatt & Sharma (2017), Eng. Struct. 150:599-621 — test curve of specimen FBN.' },
    { cat: 'Validation', title: 'Noh et al. (2017) — Exp. 2, Pires M1 bare frame', file: 'Noh2017_Exp2_M1_bare.oss.json',
      desc: 'One-bay RC frame (2:3 scale) of the same study.', run: 'Run PUSH-MONO / PUSH-CYCLIC.', ref: () => 'Noh, Bhatt & Sharma (2017), Eng. Struct. 150:599-621 — test curve of specimen M1.' },
    ...['B1', 'B2', 'B3', 'B4'].map(id => ({ cat: 'Validation', title: 'Benchmark ' + id + ' — ' + (OS.Bench ? OS.Bench.list.find(b => b.id === id).title : id), gen: bench(id), ref: benchRef(id),
      desc: 'Closed-form verification (see Help › Verification Benchmarks for all four with the difference table).', run: 'Analyze › Run; read the value in Show Tables › Joint displacements or Modal periods.' })),
    { cat: 'Import', title: 'Text model import sample (.e2k)', file: 'contoh_etabs.e2k', imp: 'e2k', desc: 'A small model in the .e2k text format: stories, frames, slabs, sections and loads (when present).', run: 'Read the import report, then check sections and loads in Define.' },
    { cat: 'Import', title: 'Text model import sample (.s2k)', file: 'contoh_sap2000.s2k', imp: 's2k', desc: 'The same kind of model in the .s2k table format.', run: 'Read the import report, then check the model.' }];

  LB.fetchFile = async (name) => {
    const tries = [() => fetch('/api/example?name=' + encodeURIComponent(name)), () => fetch('contoh/' + encodeURIComponent(name))];
    for (const t of tries) { try { const r = await t(); if (r.ok) return await r.text(); } catch (e) { /* next */ } }
    return null;
  };
  LB.load = async (e) => {
    if (e.gen) return { M: e.gen(), report: [] };
    const txt = await LB.fetchFile(e.file); if (txt == null) return { error: `The example file ${e.file} is in the "contoh" folder of the desktop app; in the browser open it with File › Open.` };
    if (e.imp) { const r = OS.Import[e.imp](txt, e.file); return { M: r.M, report: r.report }; }
    return { M: OS.migrate(JSON.parse(txt)), report: [] };
  };
  LB.dialog = () => {
    const App = OS.App, D = OS.Dlg, st = { cat: LB._cat || 'Learning' }, body = h('div');
    const draw = () => { body.innerHTML = ''; LB._cat = st.cat;
      body.append(h('div', { class: 'btns', style: { marginBottom: '8px' } }, ...LB.CATS.map(c => h('button', { class: 'btn' + (c === st.cat ? ' pri' : ''), onclick: () => { st.cat = c; draw(); } }, c))));
      LB.list.filter(e => e.cat === st.cat).forEach(e => { let ref = ''; try { ref = e.ref ? e.ref() : ''; } catch (x) { ref = ''; }
        body.append(h('div', { style: { border: '1px solid #dfe4ec', borderRadius: '6px', padding: '8px 10px', margin: '6px 0' } },
          h('div', { style: { display: 'flex', justifyContent: 'space-between', gap: '8px', alignItems: 'center' } }, h('b', {}, e.title),
            h('button', { class: 'btn pri', onclick: async () => { const r = await LB.load(e); if (r.error) return OS.say(r.error); D.close(); App.snapshot(); App.replaceModel(r.M); App.viewer && App.viewer.setView('3D'); if (r.report.length) OS.say(r.report.join('\n')); else App.toast('Example opened: ' + e.title, 3000); } }, 'Open')),
          h('div', { class: 'small' }, e.desc), h('div', { class: 'small' }, h('b', {}, 'Try: '), e.run), ref ? h('div', { class: 'small' }, h('b', {}, 'Reference: '), ref) : '')); }); };
    draw(); D.open('Example Library', body, [h('button', { class: 'btn pri', onclick: () => D.close() }, 'Close')], '760px');
  };
})(typeof window !== 'undefined' ? window : globalThis);
