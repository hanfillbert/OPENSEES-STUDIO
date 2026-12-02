/* OpenSees Studio — start screen (shown when the program opens; Help › Start Screen shows it again). */
(function (G) {
  const OS = G.OS, h = OS.h;
  OS.APP_VERSION = '1.5';
  // the start screen shows the OpenSees version actually found by the local server (ops.version())
  const fillEngine = (n) => { const e = document.getElementById('spEngine'), i = OS.Local && OS.Local.info && OS.Local.info.opensees;
    if (e && i && i.ok) e.textContent = 'OpenSees ' + i.version + ' (OpenSeesPy)'; else if (n > 0) setTimeout(() => fillEngine(n - 1), 500); };
  setTimeout(() => fillEngine(20), 300);
  const S = OS.Splash = {};
  const feat = (t, d) => h('div', { class: 'spf' }, h('b', {}, t), h('div', {}, d));
  const ico = {
    views: '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="8" height="8"/><rect x="13" y="3" width="8" height="8"/><rect x="3" y="13" width="8" height="8"/><rect x="13" y="13" width="8" height="8"/></svg>',
    curve: '<svg viewBox="0 0 24 24"><path d="M3 21V3M3 21h18M4 19c3-9 7-12 16-13"/></svg>',
    play: '<svg viewBox="0 0 24 24"><path d="M6 4l14 8-14 8z"/></svg>',
    hinge: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M2 12h6M16 12h6"/></svg>',
    win: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14"/><path d="M3 9h18"/></svg>',
    text: '<svg viewBox="0 0 24 24"><path d="M4 6h16M4 12h10M4 18h13"/></svg>'
  };
  const news = [
    ['views', 'Instagram & TikTok formats', 'Dashboard videos in 9:16 (Story / Reels / TikTok), 4:5 feed, 1:1 or 16:9 — saved as MP4.'],
    ['curve', 'Real earthquakes', 'El Centro 1940 and Chi-Chi 1999 records included, ready to use.'],
    ['hinge', 'Test to failure', '10-storey examples with pushover to collapse and IDA (lumped hinges or fiber).'],
    ['win', 'Calmer panels', 'Explorer | Charts tabs, no automatic switching, a clear "no results yet" screen.'],
    ['text', 'Customizable dashboard', 'Panels, layout, colours and texts saved with the model.'],
    ['play', 'Convergence everywhere', 'Iterations and residuals per step — live, in charts and in the dashboard.'],
    ['hinge', 'Concrete & confinement', 'Concrete06/07/CM/D, ASDConcrete1D …; Mander, ConfinedConcrete01 and FRP-jacket confinement.'],
    ['play', 'Solver settings', 'Choose constraints, system, test, algorithm and the time-history integrator.']
  ];
  const older = [
    ['1.4', 'Response dashboard, convergence charts, square wall mesh, forces at every step, application logo.'],
    ['1.3', 'Start screen, run bar with live chart, multi-view post-processing, charts on the left, pop-up editors, unified load assignment, frame force and stress contours, time-history charts, compact toolbar.'],
    ['1.2.3', 'Plastic hinge yield fix (steel yield in the end section).'],
    ['1.2.2', 'Smooth animation export; duration and frame-rate options.'],
    ['1.2.1', 'Windows build fixes; OpenSeesPy 3.8 (Python 3.12) bundled and tested inside the exe.'],
    ['1.2', 'Orbit / pan / zoom tools, snapping, copy / paste / move / replicate, quick assign, Windows installer.'],
    ['1.1', 'English UI, drafting-sheet theme, plan per story and elevation per grid line.'],
    ['1.0', 'Fiber sections, plastic hinges with ASCE 41 criteria, MVLEM walls, infill struts, isolators, pushover, NLTHA, IDA, interactive database, ETABS / SAP2000 import.']
  ];
  S.show = () => {
    if (document.getElementById('splash')) return;
    const close = () => { el.remove(); removeEventListener('keydown', key); };
    const key = (e) => { if (e.key === 'Enter' || e.key === 'Escape') close(); };
    const all = h('div', { class: 'spall', style: { display: 'none' } }, ...older.map(([v, t]) => h('div', {}, h('b', {}, 'v' + v + ' '), t)));
    const tog = h('a', { href: '#', onclick: (e) => { e.preventDefault(); const o = all.style.display === 'none'; all.style.display = o ? '' : 'none'; tog.textContent = (o ? '▼' : '▶') + ' All updates'; } }, '▶ All updates');
    const el = h('div', { id: 'splash' }, h('div', { class: 'spin' },
      h('div', { class: 'splogo' }, h('div', { class: 'spmark', html: OS.LOGO_SVG || '' }), h('span', {}, 'OpenSees', h('em', {}, ' Studio'))),
      h('h2', {}, 'From grid lines to collapse, one step at a time.'),
      h('p', { class: 'spsub' }, 'Nonlinear structural analysis — pre- and post-processor for OpenSees, with OpenSeesPy built in'),
      h('div', { class: 'spfs' },
        feat('Fast 3D modelling', 'Grid lines, stories, plan and elevation views, snapping, copy, replicate and quick assign.'),
        feat('Nonlinear from fiber to wall', 'Fiber sections, plastic hinges with ASCE 41 colours, MVLEM walls, infill struts and isolators.'),
        feat('Watch it respond', 'Live progress and response curves while it runs; step playback and video afterwards.'),
        feat('Checked with real OpenSees', 'Every build runs OpenSees inside the program and compares against closed-form and test results.')),
      h('div', { class: 'spedu' }, 'This program is written for educational purposes only.'),
      h('button', { class: 'spgo', onclick: close }, 'Continue'),
      h('div', { class: 'spnew' }, h('div', { class: 'spnh' }, h('b', {}, "What's new"), h('span', { class: 'spver' }, 'Version ' + OS.APP_VERSION + ' · ', h('span', { id: 'spEngine' }, 'OpenSees 3.8 (OpenSeesPy, bundled)'))),
        h('div', { class: 'spcards' }, ...news.map(([i, t, d]) => h('div', { class: 'spc' }, h('div', { class: 'spi', html: ico[i] }), h('div', {}, h('b', {}, t), h('div', {}, d))))),
        tog, all),
      h('div', { class: 'spcred' },
        h('p', {}, 'Developed by Ir. Fillbert Hanselly Njoko, S.T., M.T., Dr. Asdam Tambusay, Prof. Priyo Suprobo from Smart and Resilient Infrastructure Laboratory, Institut Teknologi Sepuluh Nopember © 2026'),
        h('p', {}, 'Special acknowledgement to Dr. Benny Suryanto from Heriot-Watt University'),
        h('p', {}, 'This work is supported by the LPDP scholarship from the Indonesia Endowment Fund for Education (LPDP), Ministry of Finance of the Republic of Indonesia.'),
        h('p', { class: 'spos' }, 'Analysis engine: OpenSees — Open System for Earthquake Engineering Simulation, Pacific Earthquake Engineering Research Center (PEER), University of California, Berkeley.'),
        OS.LOGOS ? h('img', { class: 'splogos', src: 'data:image/png;base64,' + OS.LOGOS, alt: 'ITS and LPDP' }) : '')));
    document.body.append(el); addEventListener('keydown', key);
    setTimeout(() => { const b = el.querySelector('.spgo'); b && b.focus(); }, 50);
  };
})(typeof window !== 'undefined' ? window : globalThis);
