"""Every 'Uniaxial' model of the app in the REAL OpenSees: build it, run a cyclic deformation path
(±0.5·dy … ±10·dy, dy = 0.005), report max/min force and whether it behaved (finite, non-zero)."""
import json, math, sys
import openseespy.opensees as ops
cases = json.load(open(sys.argv[1] if len(sys.argv) > 1 else 'test/uniax_cases.json', encoding='utf-8'))
path = []
for a in (0.0025, 0.005, 0.01, 0.02, 0.04, 0.06):
    for tgt in (a, -a, 0.0):
        last = path[-1] if path else 0.0
        path += [last + (tgt - last) * k / 25 for k in range(1, 26)]
bad = 0
for i, c in enumerate(cases, start=1):
    try:
        ops.wipe(); ops.model('basic', '-ndm', 1, '-ndf', 1)
        if c['type'] == 'MinMax':
            ops.uniaxialMaterial(c['inner']['type'], 900, *c['inner']['args']); ops.uniaxialMaterial('MinMax', i, 900, *c['args'])
        else:
            ops.uniaxialMaterial(c['type'], i, *c['args'])
        ops.testUniaxialMaterial(i)
        f = []
        for e in path:
            if c.get('rate'):
                ops.setStrain(e, (e - (f and path[len(f) - 1] or 0)) / 0.01)
            else:
                ops.setStrain(e)
            f.append(ops.getStress())
        ok = all(math.isfinite(v) for v in f) and max(abs(v) for v in f) > 0
        print(('OK   ' if ok else 'BAD  ') + '%-20s %-20s Fmax=%10.2f Fmin=%10.2f at d=0.005: %10.2f' % (c['model'], c['type'], max(f), min(f), f[25]))
        bad += not ok
    except Exception as ex:  # noqa: BLE001
        print('FAIL %-20s %s' % (c['model'], ex)); bad += 1
print('RESULT', 'all uniaxial models OK' if not bad else '%d problem(s)' % bad)
