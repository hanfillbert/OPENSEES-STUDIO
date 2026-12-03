"""Print a compact summary of pushover curves from an OpenSees Studio results file (used in CI logs).
Usage: python tools/print_curves.py results.json   -> lines 'CURVE <case> d_mm V_kN ...' + peaks + periods."""
import json, sys
r = json.load(open(sys.argv[1], encoding='utf-8'))
for name, c in r['cases'].items():
    if c.get('modes'):
        print('PERIODS', name, ' '.join('%.4f' % m['T'] for m in c['modes'][:3]))
    if c.get('caseType') == 'TimeHistory':
        h = c.get('hist', {})
        print('TH', name, 'ok=%s' % c.get('ok'), c.get('msg'), 'time=%.0fs' % c.get('time', 0))
        print('TH', name, 'peak drift', ' '.join('%s=%.5f' % kv for kv in c.get('driftEnv', {}).items()))
        print('TH', name, 'residual drift', ' '.join('%s=%.5f' % kv for kv in c.get('residualDrift', {}).items()))
        print('TH', name, 'PFA (g)', ' '.join('%s=%.3f' % kv for kv in c.get('pfa', {}).items()))
        for k in ('roof', 'base'):
            v = h.get(k)
            if v and isinstance(v[0], (int, float)):
                print('TH', name, 'max|%s|=%.4f' % (k, max(abs(x) for x in v)))
        if h.get('time') and h.get('roof') and isinstance(h['roof'][0], (int, float)):
            t, u = h['time'], h['roof']; step = max(1, len(t) // 400)
            pts = ['%.2f,%.5f' % (t[i], u[i]) for i in range(0, len(t), step)]
            for i in range(0, len(pts), 40):
                print('THROOF', name, ' '.join(pts[i:i + 40]))
        if h.get('base') and isinstance(h['base'][0], (int, float)):
            t, v = h['time'], h['base']; step = max(1, len(t) // 400)
            pts = ['%.2f,%.2f' % (t[i], v[i]) for i in range(0, len(t), step)]
            for i in range(0, len(pts), 40):
                print('THBASE', name, ' '.join(pts[i:i + 40]))
    hm = c.get('hingeMax')
    if hm:
        mon = c.get('mon') or {}
        first = {k: v.get('x') for k, v in (mon.get('hingeFirst') or {}).items()}
        # yielded = plastic rotation >= 2e-4 rad (YIELD_TOL of the runner, level B); tiny positive values are round-off
        print('HINGES', name, 'n=%d yielded(B, thp>=2e-4)=%d thp>=0.005: %d thp>=0.01: %d max thp=%.5f rad' % (len(hm), sum(1 for v in hm if v >= 2e-4),
              sum(1 for v in hm if v >= 0.005), sum(1 for v in hm if v >= 0.01), max(hm)), 'first:', first)
        hz = (r.get('model') or {}).get('hingeZ')
        hg = (r.get('model') or {}).get('hinges') or []
        if len(hg) == len(hm):
            # final state per hinge with the acceptance criteria of the model (same rule as OS.Hinge.classify)
            cnt = {}
            for v, g in zip(hm, hg):
                ac, lv, best = g.get('ac') or {}, 'A', -1
                for k, lim in (('B', 2e-4), ('IO', ac.get('IO')), ('LS', ac.get('LS')), ('CP', ac.get('CP')), ('C', ac.get('a')), ('E', ac.get('b'))):
                    if lim and lim > 0 and abs(v) >= lim and lim >= best:
                        lv, best = k, lim
                cnt[lv] = cnt.get(lv, 0) + 1
            print('HINGESTATES', name, ' '.join('%s=%d' % (k, cnt.get(k, 0)) for k in ('A', 'B', 'IO', 'LS', 'CP', 'C', 'E')))
    cv = c.get('curve')
    if not cv:
        continue
    d, v = cv['disp'], cv['shear']
    print('CASE', name, 'ok=%s' % c.get('ok'), c.get('msg'), 'n=%d' % len(d),
          'Vmax=%.2f kN at %.2f mm' % (max(v), 1000 * d[v.index(max(v))]),
          'Vmin=%.2f kN at %.2f mm' % (min(v), 1000 * d[v.index(min(v))]))
    step = max(1, len(d) // 600)
    pts = ['%.2f,%.2f' % (1000 * d[i], v[i]) for i in range(0, len(d), step)]
    for i in range(0, len(pts), 40):
        print('CURVE', name, ' '.join(pts[i:i + 40]))
