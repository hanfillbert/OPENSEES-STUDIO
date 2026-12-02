"""Checks that every solver option offered in Analyze > Solver Settings is accepted by the real OpenSees:
a 1-DOF nonlinear SDOF (Steel02 spring + mass) is run under a sine ground motion with each combination."""
import math
import openseespy.opensees as ops

def run(constraints='Transformation', numberer='RCM', system='UmfPack', test='NormDispIncr', tol=1e-8, algo=('Newton',), integ=('Newmark', 0.5, 0.25)):
    ops.wipe(); ops.model('basic', '-ndm', 1, '-ndf', 1)
    ops.node(1, 0.0); ops.node(2, 0.0); ops.fix(1, 1); ops.mass(2, 10.0)
    ops.uniaxialMaterial('Steel02', 1, 100.0, 1000.0, 0.02, 18, 0.925, 0.15)
    ops.element('zeroLength', 1, 1, 2, '-mat', 1, '-dir', 1)
    vals = [3.0 * math.sin(2 * math.pi * 1.5 * k * 0.01) for k in range(300)]
    ops.timeSeries('Path', 1, '-dt', 0.01, '-values', *vals)
    ops.pattern('UniformExcitation', 1, 1, '-accel', 1)
    if constraints == 'Penalty':
        ops.constraints('Penalty', 1e12, 1e12)
    else:
        ops.constraints(constraints)
    ops.numberer(numberer); ops.system(system); ops.test(test, tol, 50, 0); ops.algorithm(*algo); ops.integrator(*integ)
    ops.analysis('Transient')
    ok = ops.analyze(300, 0.01)
    return ok, ops.nodeDisp(2, 1)

bad = 0
cases = []
for c in ('Transformation', 'Penalty', 'Lagrange', 'Plain'):
    cases.append(('constraints ' + c, dict(constraints=c)))
for n in ('RCM', 'AMD', 'Plain'):
    cases.append(('numberer ' + n, dict(numberer=n)))
for s in ('UmfPack', 'SparseGeneral', 'BandGeneral', 'BandSPD', 'ProfileSPD', 'SparseSYM', 'FullGeneral'):
    cases.append(('system ' + s, dict(system=s)))
for t, tol in (('NormDispIncr', 1e-8), ('EnergyIncr', 1e-10), ('NormUnbalance', 1e-6), ('RelativeNormDispIncr', 1e-8), ('RelativeEnergyIncr', 1e-8), ('RelativeNormUnbalance', 1e-6)):
    cases.append(('test ' + t, dict(test=t, tol=tol)))
for a in (('Newton',), ('Newton', '-initial'), ('ModifiedNewton',), ('ModifiedNewton', '-initial'), ('KrylovNewton',), ('NewtonLineSearch', 0.8), ('BFGS',), ('Broyden',)):
    cases.append(('algorithm ' + ' '.join(map(str, a)), dict(algo=a)))
r = 0.8
for i in (('Newmark', 0.5, 0.25), ('Newmark', 0.5, 1 / 6), ('HHT', 0.9), ('GeneralizedAlpha', (2 - r) / (1 + r), 1 / (1 + r)), ('TRBDF2',)):
    cases.append(('integrator ' + ' '.join('%.4g' % x if isinstance(x, float) else str(x) for x in i), dict(integ=i)))
for name, kw in cases:
    try:
        ok, u = run(**kw)
        print(('OK  ' if ok == 0 else 'NCONV ') + '%-40s u_end=%9.5f' % (name, u))
        bad += ok != 0
    except Exception as ex:  # noqa: BLE001
        print('FAIL %-40s %s' % (name, ex)); bad += 1
print('RESULT', 'all solver options accepted' if not bad else '%d problem(s)' % bad)
