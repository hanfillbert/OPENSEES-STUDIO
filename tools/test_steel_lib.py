# OpenSees check of the steel library (phase G1): every material of test/steel_lib_cases.json is created in OpenSees and
# driven through a cyclic strain history (±0.5 %, ±1 %, ±2 %, ±4 %, then +8 %); prints peak stresses (MPa). Fails on error / NaN.
import json, math, os, sys
import openseespy.opensees as ops
cases = json.load(open(sys.argv[1] if len(sys.argv) > 1 else 'test/steel_lib_cases.json'))
hist = []
for a in (0.005, 0.01, 0.02, 0.04):
    hist += [a, -a]
hist += [0.08]
bad = 0
for name, d in cases:
    ops.wipe(); ops.model('basic', '-ndm', 1, '-ndf', 1)
    ops.uniaxialMaterial(d['type'], 1, *d['args'])
    ops.testUniaxialMaterial(1)
    e0, smax, smin, n = 0.0, 0.0, 0.0, 50
    s_at = {}
    for tgt in hist:
        for k in range(1, n + 1):
            e = e0 + (tgt - e0) * k / n
            ops.setStrain(e); s = ops.getStress() / 1000.0
            if not math.isfinite(s): bad += 1; break
            smax, smin = max(smax, s), min(smin, s)
        s_at[tgt] = round(s, 1); e0 = tgt
    print(f"{name:36s} max {smax:8.1f} min {smin:8.1f} MPa   at +0.5% {s_at[0.005]:7.1f}  at +8% {s_at[0.08]:7.1f}")
print('steel library OpenSees check', 'FAILED' if bad else 'OK')
sys.exit(1 if bad else 0)
