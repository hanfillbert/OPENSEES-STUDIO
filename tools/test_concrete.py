"""Runs every concrete material the app generates in the REAL OpenSees (units kN, m; stress kN/m2 -> printed in MPa).
Prints: peak compressive stress, strain at peak, stress at -0.01, peak tension, residual after a compression cycle.
Exit code 1 if a material cannot be built or its peak compressive stress is off (unconfined: 25-33 MPa)."""
import json, sys
import openseespy.opensees as ops

cases = json.load(open(sys.argv[1] if len(sys.argv) > 1 else 'test/concrete_cases.json', encoding='utf-8'))
bad = 0

def path(tag, strains):
    ops.testUniaxialMaterial(tag)
    out = []
    for e in strains:
        ops.setStrain(e)
        out.append((e, ops.getStress() / 1000.0))
    return out

def mk(c, tag):
    if c.get('pre'):  # material built in MPa and scaled (Multiplier)
        ops.uniaxialMaterial(c['pre']['type'], 10000 + tag, *c['pre']['args'])
        ops.uniaxialMaterial(c['type'], tag, 10000 + tag, *c['args'])
    else:
        ops.uniaxialMaterial(c['type'], tag, *c['args'])

def ramp(a, b, n):
    return [a + (b - a) * k / n for k in range(1, n + 1)]

for i, c in enumerate(cases, start=1):
    name = f"{c['model']} K={c['K']}"
    try:
        ops.wipe(); ops.model('basic', '-ndm', 1, '-ndf', 1)
        mk(c, i)
        mono = path(i, ramp(0.0, -0.01, 400))
        ops.wipe(); ops.model('basic', '-ndm', 1, '-ndf', 1); mk(c, i)
        ten = path(i, ramp(0.0, 0.001, 200))
        ops.wipe(); ops.model('basic', '-ndm', 1, '-ndf', 1); mk(c, i)
        cyc = path(i, ramp(0.0, -0.003, 100) + ramp(-0.003, 0.0005, 100) + ramp(0.0005, -0.006, 150))
    except Exception as ex:  # noqa: BLE001
        print(f"FAIL {name}: {ex}"); bad += 1; continue
    smin = min(mono, key=lambda p: p[1])
    tmax = max(s for _, s in ten)
    zero_cross = [s for e, s in cyc[100:200] if abs(s) < 1e9]
    if c['K'] == 'sec':   # confined core: at least f'c, and not absurd
        ok = (24 if 'ConfinedConcrete01' in c['model'] else 30) <= -smin[1] <= 100   # CC01 (Braga) may confine less than Mander
        name += '  (Mander f\'cc %.1f)' % c.get('fccInfo', 0)
    else:
        ok = smin[1] < 0 and (c['K'] > 1 or 25 <= -smin[1] <= 33)
    if c['model'].startswith('FRPConfinedConcrete02/Ultimate') or c['model'] == 'FRPConfinedConcrete02':
        ok = smin[1] < -32   # confined by the jacket: above f'c
    if not ok: bad += 1
    print(f"{'OK  ' if ok else 'BAD '}{name:34s} fpeak={smin[1]:8.2f} MPa at eps={smin[0]:.5f}  s(-0.01)={mono[-1][1]:8.2f}  ft,max={tmax:6.3f}  "
          f"after unload s(+0.0005)={cyc[199][1]:7.3f}  reload s(-0.006)={cyc[-1][1]:8.2f}")
    print('   CURVE', name, ' '.join(f"{-e*1000:.2f}:{-sv:.1f}" for e, sv in mono[19::20]))
# --- diagnostics for FRPConfinedConcrete02 (sign / unit variants), printed only ---
for lab, args in (('MPa as documented', [-30.0, 25743.0, 0.002, 3.0, 1287.0, 1]), ('ec0 negative', [-30.0, 25743.0, -0.002, 3.0, 1287.0, 1]),
                  ('fc0 positive', [30.0, 25743.0, 0.002, 3.0, 1287.0, 1]), ('JacketC doc', [-30.0, 25743.0, 0.002, '-JacketC', 1.0, 230000.0, 0.009, 250.0, 3.0, 1287.0, 1]), ('JacketC ec0 neg', [-30.0, 25743.0, -0.002, '-JacketC', 1.0, 230000.0, 0.009, 250.0, 3.0, 1287.0, 1]), ('Ultimate ec0,ecu neg', [-30.0, 25743.0, -0.002, '-Ultimate', -50.0, -0.015, 3.0, 1287.0, 1])):
    for sgn in (-1, 1):
        try:
            ops.wipe(); ops.model('basic', '-ndm', 1, '-ndf', 1); ops.uniaxialMaterial('FRPConfinedConcrete02', 1, *args)
            pts = path(1, ramp(0.0, sgn * 0.01, 200))
            print('   FRP-DIAG %-18s strain %+d: s(0.002)=%8.3f s(0.01)=%8.3f [kN/m2/1000]' % (lab, sgn, pts[39][1] * 1000, pts[-1][1] * 1000))
        except Exception as ex:  # noqa: BLE001
            print('   FRP-DIAG', lab, 'error', ex)
print('RESULT', 'all concrete models OK' if bad == 0 else f'{bad} problem(s)')
sys.exit(1 if bad else 0)
