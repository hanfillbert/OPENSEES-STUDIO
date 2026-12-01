# CI smoke test, run INSIDE the packaged exe (OpenSeesStudio.exe --run-script ci_smoke.py --out=...).
# Cantilever, L = 3 m, E = 2e8 kN/m2, I = 1e-3 m4, P = 10 kN -> tip disp = P L^3 / (3 E I) = 4.5e-4 m.
import sys, json
import openseespy.opensees as ops
out = [a[6:] for a in sys.argv if a.startswith('--out=')][0]
ops.wipe(); ops.model('basic', '-ndm', 2, '-ndf', 3)
ops.node(1, 0, 0); ops.node(2, 0, 3); ops.fix(1, 1, 1, 1)
ops.geomTransf('Linear', 1); ops.element('elasticBeamColumn', 1, 1, 2, 0.1, 2e8, 1e-3, 1)
ops.timeSeries('Linear', 1); ops.pattern('Plain', 1, 1); ops.load(2, 10, 0, 0)
ops.system('BandGen'); ops.numberer('Plain'); ops.constraints('Plain')
ops.integrator('LoadControl', 1.0); ops.algorithm('Linear'); ops.analysis('Static'); ops.analyze(1)
u = ops.nodeDisp(2, 1); exact = 10 * 3 ** 3 / (3 * 2e8 * 1e-3)
print('@@P ' + json.dumps({'step': 1, 'n': 1}), '— unicode ok ✓', flush=True)
with open(out, 'w', encoding='utf-8') as fh:
    json.dump({'u': u, 'exact': exact, 'ok': abs(u - exact) / exact < 1e-6}, fh)
