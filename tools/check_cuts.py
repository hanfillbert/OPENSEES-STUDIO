"""Checks the section-cut forces of test/cuts_res.json against equilibrium (expected loads in test/cuts_expect.json)."""
import json, sys
r = json.load(open(sys.argv[1])); ex = json.load(open(sys.argv[2]))
c = r['cases']['LATX']; cuts = c['cuts']['max']
bx, a1 = cuts['BASE'][6], cuts['ABOVE1'][6]
print('CUTCHECK LATX  BASE FX = %.2f kN (applied total %.1f)   ABOVE1 FX = %.2f kN (applied above storey 1 %.1f)' % (bx, ex['tot'], a1, ex['above1']))
print('CUTCHECK reactions base FX = %.2f kN' % c['base']['max'][0])
piers = {k: v for k, v in cuts.items() if '|' in k}
for k in sorted(piers):
    print('CUTCHECK pier', k, ' '.join('%.2f' % x for x in piers[k][:6]))
d = r['cases']['DEAD']['cuts']['max']['BASE']
print('CUTCHECK DEAD BASE P = %.2f kN (compression -), FZ = %.2f, base reaction FZ = %.2f' % (d[0], d[8], r['cases']['DEAD']['base']['max'][2]))
print('CUTCHECK combo C1 BASE', r['combos']['C1']['cuts']['max']['BASE'][:6])
ok = abs(abs(bx) - ex['tot']) < 0.01 * ex['tot'] + 0.5 and abs(abs(a1) - ex['above1']) < 0.01 * ex['above1'] + 0.5
print('CUTCHECK', 'PASS' if ok else 'FAIL')
sys.exit(0 if ok else 1)
