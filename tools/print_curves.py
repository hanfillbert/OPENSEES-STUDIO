"""Print a compact summary of pushover curves from an OpenSees Studio results file (used in CI logs).
Usage: python tools/print_curves.py results.json   -> lines 'CURVE <case> d_mm V_kN ...' + peaks + periods."""
import json, sys
r = json.load(open(sys.argv[1], encoding='utf-8'))
for name, c in r['cases'].items():
    if c.get('modes'):
        print('PERIODS', name, ' '.join('%.4f' % m['T'] for m in c['modes'][:3]))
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
