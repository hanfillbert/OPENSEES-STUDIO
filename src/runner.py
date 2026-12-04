#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
OpenSees Studio — generated OpenSeesPy model + analysis runner.
Units: kN, m, ton, s.

Usage:
    pip install openseespy
    python THIS_FILE.py                 # run all load cases
    python THIS_FILE.py --cases DEAD,MODAL
    python THIS_FILE.py --tcl           # also write the commands given (THIS_FILE_commands .json/.py/.tcl)
    python THIS_FILE.py --build-only    # only the model-definition commands, no analysis (OpenSees not needed)

Output: THIS_FILE_results.json  -> open it in OpenSees Studio (File > Import Results).
"""
import json
import math, os, sys, time

try:
    import openseespy.opensees as ops
except ImportError:  # pragma: no cover
    if '--build-only' not in sys.argv:
        sys.exit("OpenSeesPy is not installed. Run:  pip install openseespy")
    ops = None   # --build-only: the model commands are only listed, OpenSees is not needed

MODEL = json.loads(r'''__MODEL_JSON__''')
BASE = os.path.abspath(__file__)
for _ext in ('.txt', '.py'):
    if BASE.lower().endswith(_ext):
        BASE = BASE[:-len(_ext)]
OUT = BASE + '_results.json'
CMD_OUT = None   # --commands=PATH (or --tcl): list every OpenSees command the runner gives, as JSON + readable .py / .tcl
for _a in sys.argv[1:]:
    if _a.startswith('--commands='):
        CMD_OUT = _a.split('=', 1)[1]
    elif _a == '--tcl':
        CMD_OUT = BASE + '_commands.json'
if '--build-only' in sys.argv and not CMD_OUT:
    CMD_OUT = BASE + '_commands.json'
PART = (0, 1)
for _a in sys.argv[1:]:
    if _a.startswith('--out='):
        OUT = _a.split('=', 1)[1]
    if _a.startswith('--part='):
        _k, _n = _a.split('=', 1)[1].split('/')
        PART = (int(_k), max(1, int(_n)))
LOG = []


def log(*a):
    s = ' '.join(str(x) for x in a)
    LOG.append(s)
    try:
        print(s, flush=True)
    except UnicodeEncodeError:   # Windows console code page without the character (e.g. Greek letters)
        print(s.encode('ascii', 'replace').decode('ascii'), flush=True)


# machine-readable progress for the OpenSees Studio app (one JSON line per update, prefixed with @@P)
PROG = {'case': '', 'ci': 0, 'nc': 1, 'last': -1.0, 't0': time.time()}


def progress(k=None, n=None, stage=None):
    frac = 0.0 if not n else min(1.0, (k + 1) / float(n))
    tot = (PROG['ci'] + frac) / max(1, PROG['nc'])
    if stage is None and tot - PROG['last'] < 0.004 and frac < 1.0:
        return
    PROG['last'] = tot
    print('@@P ' + json.dumps({'case': PROG['case'], 'ci': PROG['ci'], 'nc': PROG['nc'], 'step': (k + 1) if n else 0, 'n': n or 0,
                               'case_frac': round(frac, 4), 'total': round(tot, 4), 'stage': stage or 'run', 'elapsed': round(time.time() - PROG['t0'], 1)}), flush=True)


# ---------- command trace (--commands / --tcl / --build-only) ----------
# Every call that changes the OpenSees domain or the analysis is recorded in the order given; queries (results, tags,
# test norms) are not. The trace is the exact list of commands of this run, including solver fallbacks and sub-steps.
TRACE = {'on': False, 'cmds': [], 'marks': []}
CMD_QUERIES = {'nodeDisp', 'nodeVel', 'nodeAccel', 'nodeReaction', 'nodeResponse', 'nodeEigenvector', 'nodeCoord', 'eleForce',
               'eleResponse', 'eleNodes', 'basicForce', 'basicDeformation', 'sectionForce', 'sectionDeformation', 'testNorm',
               'testIter', 'systemSize', 'version', 'testUniaxialMaterial', 'setStrain', 'reactions', 'printModel', 'logFile'}


def _cmd_arg(x):
    if isinstance(x, bool):
        return int(x)
    if isinstance(x, (int, float, str)):
        return x
    try:
        return float(x)
    except Exception:
        return str(x)


class _CmdTracer(object):
    def __init__(self, real):
        self._real = real

    def __getattr__(self, name):
        real = self._real
        if real is not None:
            f = getattr(real, name)
        elif name == 'getEleTags':
            f = lambda *a: [e['tag'] for e in MODEL['elements']]
        elif name == 'eigen':
            f = lambda *a: [1.0] * int(a[-1])
        else:
            f = lambda *a, **k: 0
        if name in CMD_QUERIES or name.startswith('get') or not callable(f):
            return f

        def call(*a, **k):
            if TRACE['on']:
                TRACE['cmds'].append([name, [_cmd_arg(x) for x in a]])
            return f(*a, **k)
        return call


if CMD_OUT:
    ops = _CmdTracer(ops)


def _py_val(x):
    return repr(x) if isinstance(x, str) else ('%.10g' % x if isinstance(x, float) else str(x))


def _tcl_args(name, args):
    out, i = [], 0
    while i < len(args):
        x = args[i]
        if name == 'timeSeries' and x == '-values':   # Tcl takes the list in braces
            j = i + 1
            while j < len(args) and not isinstance(args[j], str):
                j += 1
            out += ['-values', '{' + ' '.join(_py_val(v) for v in args[i + 1:j]) + '}']
            i = j
            continue
        out.append(x if isinstance(x, str) else _py_val(x))
        i += 1
    return out


def _collapse(cmds):
    """consecutive identical commands -> [name, args, count]"""
    res = []
    for c in cmds:
        if res and res[-1][0] == c[0] and res[-1][1] == c[1]:
            res[-1][2] += 1
        else:
            res.append([c[0], c[1], 1])
    return res


def write_commands(path):
    cmds, marks = TRACE['cmds'], TRACE['marks']
    root = path[:-5] if path.lower().endswith('.json') else path
    with open(root + '.json', 'w', encoding='utf-8') as f:
        json.dump({'model': m['name'], 'units': 'kN, m, s (mass t)', 'cmds': cmds, 'marks': marks}, f)
    at = {mk['at']: mk['case'] for mk in marks}
    head = ['OpenSees Studio - commands given for model "%s"' % m['name'],
            'Units: kN, m, s (mass t). Compression negative. Recorded from a run of the OpenSees Studio runner:',
            'a replay of the exact commands, including solver fallbacks and sub-steps (repeated identical commands are looped).',
            'Results are not recorded here - run the model in OpenSees Studio for them.']
    py = ['# ' + h for h in head] + ['import openseespy.opensees as ops', '']
    tcl = ['# ' + h for h in head] + ['']
    block = None   # Tcl: section Fiber { patch / layer / fiber }  and  pattern Plain { load / eleLoad / sp }
    k = 0
    for name, args, n in _collapse(cmds):
        if k in at:
            if block:
                tcl.append('}')
                block = None
            py += ['', '# ---- load case: %s ----' % at[k]]
            tcl += ['', '# ---- load case: %s ----' % at[k]]
        k += n
        pl = 'ops.%s(%s)' % (name, ', '.join(_py_val(a) for a in args))
        py.append(pl if n == 1 else 'for _ in range(%d):\n    %s' % (n, pl))
        if block == 'section' and name not in ('patch', 'layer', 'fiber') or block == 'pattern' and name not in ('load', 'eleLoad', 'sp'):
            tcl.append('}')
            block = None
        tl = ' '.join([name] + _tcl_args(name, args))
        if block:
            tl = '    ' + tl
        if name == 'section' and args and args[0] == 'Fiber' or name == 'pattern' and args and args[0] == 'Plain':
            block = 'section' if name == 'section' else 'pattern'
            tl += ' {'
        tcl.append(tl if n == 1 else 'for {set i 0} {$i < %d} {incr i} { %s }' % (n, tl))
    if block:
        tcl.append('}')
    with open(root + '.py', 'w', encoding='utf-8') as f:
        f.write('\n'.join(py) + '\n')
    with open(root + '.tcl', 'w', encoding='utf-8') as f:
        f.write('\n'.join(tcl) + '\n')
    log('Commands written: %s(.json/.py/.tcl), %d commands' % (root, len(cmds)))


m = MODEL
G = m.get('g', 9.81)
NODE_TAGS = [r[0] for r in m['nodes']]
NODE_XYZ = {r[0]: r[1:4] for r in m['nodes']}
COORD = {r[0]: r[1:] for r in m['nodes']}
FRAME_TAGS = [f['tag'] for f in m['frames']]
LINK_TAGS = [l['tag'] for l in m['links']]
SHELL_TAGS = [s['tag'] for s in m['shells'] if s.get('tag')]
BASE_NODES = sorted(set(m['baseNodes']))
MASSES = {int(k): v for k, v in m['masses'].items()}
MDIR = m.get('massDirs', [1, 1, 0])
DIRIDX = {'X': 0, 'Y': 1, 'Z': 2}
CASES = {c['name']: c for c in m['cases']}
FUNCS = {f['name']: f for f in m['functions']}
STORIES = m['stories']
LAYERED_FALLBACK = set()
FLEN = {f['tag']: f.get('Lf', f['L']) for f in m['frames']}   # flexible length (face to face when rigid end offsets are used)
ELW = {}  # element tag -> accumulated [wy, wz, wx] of applied beamUniform loads
ZL_TAGS = []  # zeroLength springs (lumped hinges, releases, links): no stiffness-proportional damping
NST = 5   # stations along each frame element for force diagrams
SECPOST = m.get('secPost', {})
FIBER = {e['tag']: e['np'] for e in m['elements'] if e['type'] in ('forceBeamColumn', 'dispBeamColumn')}
HINGES = m.get('hinges', [])
ELE_TOP = {e['tag']: max(NODE_XYZ[n][2] for n in e['nodes']) for e in m['elements'] if all(n in NODE_XYZ for n in e['nodes'])}
TRUSS = {e['tag'] for e in m['elements'] if e['type'] in ('Truss', 'corotTruss')}
MVLEM = m.get('mvlem', [])
SCUTS = m.get('cuts', [])   # user section cuts, piers, spandrels (the story-shear cuts are CUTS below)
INFILLS = m.get('infills', [])
SHSPR = m.get('shearSprings', [])   # shear-critical columns: drift at shear / axial failure (Elwood & Moehle 2005)
BRBS = m.get('brbs', [])   # buckling-restrained braces: max elongation / shortening (m) from the end-joint displacements
EBFL = m.get('ebfLinks', [])   # EBF shear links: max link rotation = shear-spring deformation / e
JTSPR = m.get('jointSprings', [])   # RC joints: rotational joint shear springs (ASCE 41-17 joint strength)
HLEV = ['A', 'B', 'IO', 'LS', 'CP', 'C', 'E']
YIELD_TOL = 2e-4
FIBER_TAGS = sorted(FIBER)
SHELL_T = {s['tag']: s.get('t', 0.2) for s in m['shells'] if s.get('tag')}
FSEC = {f['tag']: f['sec'] for f in m['frames']}
MON = m.get('monitors', [])
SNAPS = max(2, int(m.get('settings', {}).get('snaps', 30) or 30))
SNAP_MB = max(5, float(m.get('settings', {}).get('snapMB', 60) or 60))  # max. size of the stored steps per case (MB)
# interrupted runs: the results file is rewritten after every case, and long nonlinear cases also save their partial
# results every CKPT minutes (0 = off), so a run that is stopped (cancel, closed app, power cut) can be resumed.
CKPT = {'every': 60.0 * float(m.get('settings', {}).get('ckptMin', 10) or 0), 't': time.time(), 'fn': None}


def checkpoint(name, pack):
    if CKPT['fn'] is None or CKPT['every'] <= 0 or time.time() - CKPT['t'] < CKPT['every']:
        return
    t0 = time.time()
    try:
        r = pack()
        r['ok'], r['partial'] = False, True
        CKPT['fn'](name, r)
        log('  checkpoint: partial results of %s saved (%s, %.1f s)' % (name, r.get('msg', ''), time.time() - t0))
    except Exception as ex:
        log('  ! checkpoint failed:', ex)
    CKPT['t'] = time.time()
    CKPT['every'] = max(CKPT['every'], 20 * (time.time() - t0))  # never spend more than ~5 % of the time on checkpoints


def rnd(v, n=5):
    try:
        return float('%.*g' % (n, v))
    except Exception:
        return 0.0


# ------------------------------------------------------------------ model
def build_materials():
    """uniaxial/nD materials and sections only (also used by the material & section tests)"""
    for u in m['uniax']:
        ops.uniaxialMaterial(u['type'], u['tag'], *u['args'])
    for n in m['nd']:
        try:
            ops.nDMaterial(n['type'], n['tag'], *n['args'])
        except Exception as e:  # material not available in this build
            log('  ! nDMaterial', n['type'], 'failed:', e)
    for s in m['sections']:
        t = s['tag']
        if s['type'] == 'Fiber':
            ops.section('Fiber', t, '-GJ', s['GJ'])
            for p in s['patches']:
                if p['kind'] == 'rect':
                    ops.patch('rect', p['mat'], p['ny'], p['nz'], p['y1'], p['z1'], p['y2'], p['z2'])
                else:
                    ops.patch('circ', p['mat'], p['nc'], p['nr'], p['yc'], p['zc'], p['ri'], p['ro'], p['a1'], p['a2'])
            for y, z, A, mt in s['fibers']:
                ops.fiber(y, z, A, mt)
        elif s['type'] == 'Elastic':
            ops.section('Elastic', t, *s['args'])      # E A Iz Iy G J (3D)
        elif s['type'] == 'ElasticMembranePlateSection':
            ops.section('ElasticMembranePlateSection', t, *s['args'])
        elif s['type'] == 'LayeredShell':
            flat = []
            for mt, th in s['layers']:
                flat += [mt, th]
            try:
                ops.section('LayeredShell', t, len(s['layers']), *flat)
            except Exception as e:
                fb = s['fallback']
                log('  ! LayeredShell failed (%s) -> using an elastic shell for %s' % (e, s['name']))
                ops.section('ElasticMembranePlateSection', t, fb['E'], fb['nu'], fb['h'], 0.0)
                LAYERED_FALLBACK.add(t)


def build(zmax=None):
    """Create the OpenSees domain. zmax: only the part of the structure up to that elevation (staged construction)."""
    ELW.clear()
    HYIELD.clear()
    del ZL_TAGS[:]
    ops.wipe()
    ops.model('basic', '-ndm', 3, '-ndf', 6)
    keep = None if zmax is None else set(t for t, x, y, z in m['nodes'] if z <= zmax + 1e-6)
    for t, x, y, z in m['nodes']:
        if keep is None or t in keep:
            ops.node(t, x, y, z)
    for f in m['fix']:
        if keep is None or f[0] in keep:
            ops.fix(*f)
    build_materials()
    for fm in m.get('friction', []):
        ops.frictionModel(fm['type'], fm['tag'], *fm['args'])
    integ = {}
    for e in m['elements']:
        tp, tag, nd = e['type'], e['tag'], e['nodes']
        if keep is not None and not all(n in keep for n in nd):
            continue
        if tp in ('elasticBeamColumn', 'forceBeamColumn', 'dispBeamColumn'):
            tr = e['transf']
            if tr.get('off'):   # rigid end offsets (global vectors from the nodes to the element ends)
                ops.geomTransf(tr['type'], tag, *tr['vecxz'], '-jntOffset', *tr['off'])
            else:
                ops.geomTransf(tr['type'], tag, *tr['vecxz'])
            if tp == 'elasticBeamColumn':
                ops.element('elasticBeamColumn', tag, nd[0], nd[1], e['A'], e['E'], e['G'], e['J'], e['Iy'], e['Iz'], tag)
            else:
                if e.get('integ') == 'HingeRadau':
                    key = ('HR', e['sec'], e['lp'], e['secE'])
                    if key not in integ:
                        it = len(integ) + 1
                        # beamIntegration('HingeRadau', tag, secI, lpI, secJ, lpJ, secE)
                        ops.beamIntegration('HingeRadau', it, e['sec'], e['lp'], e['sec'], e['lp'], e['secE'])
                        integ[key] = it
                else:
                    key = ('Lobatto', e['sec'], e['np'])
                    if key not in integ:
                        it = len(integ) + 1
                        ops.beamIntegration('Lobatto', it, e['sec'], e['np'])
                        integ[key] = it
                if tp == 'forceBeamColumn':   # element-level iterations (OpenSees default 10, 1e-12): more help when sections soften
                    ops.element(tp, tag, nd[0], nd[1], tag, integ[key], '-iter', int(SOLV.get('eleIter', 30)), float(SOLV.get('eleTol', 1e-12)))
                else:
                    ops.element(tp, tag, nd[0], nd[1], tag, integ[key])
        elif tp in ('ShellMITC4', 'ShellDKGQ', 'ShellNLDKGQ', 'ShellDKGT', 'ShellNLDKGT', 'ASDShellQ4'):
            et = tp
            if e['sec'] in LAYERED_FALLBACK and tp in ('ShellDKGQ', 'ShellNLDKGQ', 'ASDShellQ4'):
                et = 'ShellMITC4'
            ops.element(et, tag, *nd, e['sec'])
        elif tp in ('Truss', 'corotTruss'):
            ops.element(tp, tag, nd[0], nd[1], e['A'], e['mat'])
        elif tp == 'MVLEM_3D':
            mm_ = e['m']
            ops.element('MVLEM_3D', tag, *nd, mm_, '-thick', *e['thick'], '-width', *e['width'], '-rho', *e['rho'],
                        '-matConcrete', *e['matC'], '-matSteel', *e['matS'], '-matShear', e['matSh'], '-CoR', e.get('c', 0.4))
        elif tp == 'SFI_MVLEM_3D':   # shear-flexure interaction wall: FSAM panel per macro-fiber
            ops.element('SFI_MVLEM_3D', tag, *nd, e['m'], '-thick', *e['thick'], '-width', *e['width'], '-mat', *e['mats'], '-CoR', e.get('c', 0.4))
        elif tp in ('elastomericBearingPlasticity', 'singleFPBearing'):
            ops.element(tp, tag, nd[0], nd[1], *e['args'], '-P', e['P'], '-T', e['T'], '-My', e['My'], '-Mz', e['Mz'], '-orient', *e['orient'])
        elif tp in ('zeroLength', 'twoNodeLink'):
            ops.element(tp, tag, nd[0], nd[1], '-mat', *e['mats'], '-dir', *e['dirs'], *(['-orient', *e['orient']] if e.get('orient') else []))
            ZL_TAGS.append(tag)
        elif tp == 'zeroLengthSection':   # bond-slip at a column base (unit length: elongation / rotation = section strain / curvature)
            ops.element('zeroLengthSection', tag, nd[0], nd[1], e['sec'], '-orient', *e['orient'])
            ZL_TAGS.append(tag)
    try:
        n_ok = len(ops.getEleTags())
        if n_ok != len(m['elements']) and not BUILD_CHECK and zmax is None:
            log('  ! %d of %d elements were created' % (n_ok, len(m['elements'])))
        BUILD_CHECK.append(n_ok)
    except Exception:
        pass
    for d in m['diaphragms']:
        sl = [t for t in d['slaves'] if keep is None or t in keep]
        if sl and (keep is None or d['master'] in keep):
            ops.rigidDiaphragm(3, d['master'], *sl)
    for t, ms in MASSES.items():
        if keep is not None and t not in keep:
            continue
        ops.mass(t, ms * MDIR[0], ms * MDIR[1], ms * MDIR[2], 0.0, 0.0, 0.0)
    # analysis components right away: an eigen analysis straight after the build (Modal, response spectrum, Check Model)
    # otherwise ran with the OpenSees default linear system, ~35× slower (69 s → 2 s for a 1600-node shell building)
    set_constraints()
    ops.numberer(SOLV.get('numberer', 'RCM'))
    set_system()


# ---------- solver settings (Analyze > Solver Settings); defaults = previous behaviour ----------
SOLV = dict({'constraints': 'Transformation', 'numberer': 'RCM', 'system': 'Auto', 'test': 'NormDispIncr', 'tol': 1e-6,
             'maxIter': 50, 'algorithm': 'Newton', 'fallback': True, 'thIntegrator': 'Newmark', 'gamma': 0.5, 'beta': 0.25,
             'alphaHHT': 0.9, 'rhoInf': 0.8, 'substeps': 4, 'penalty': 1e12, 'eleIter': 30, 'eleTol': 1e-12}, **(m.get('settings', {}).get('solver') or {}))


def set_system():
    sysn = SOLV.get('system', 'Auto')
    order = ('UmfPack', 'SparseGeneral', 'BandGeneral') if sysn in ('Auto', '', None) else (sysn, 'UmfPack', 'BandGeneral')
    for s in order:
        try:
            ops.system(s)
            if sysn not in ('Auto', '', None) and s != sysn:
                log('  ! system %s not available, using %s' % (sysn, s))
            return
        except Exception:
            pass


def set_constraints():
    c = SOLV.get('constraints', 'Transformation')
    if c == 'Penalty':
        ops.constraints('Penalty', float(SOLV.get('penalty', 1e12)), float(SOLV.get('penalty', 1e12)))
    elif c == 'Lagrange':
        ops.constraints('Lagrange')
    elif c == 'Plain':
        ops.constraints('Plain')
    else:
        ops.constraints('Transformation')


def algo_args(name):
    return {'Newton': ('Newton',), 'NewtonInitial': ('Newton', '-initial'), 'ModifiedNewton': ('ModifiedNewton',),
            'ModifiedNewtonInitial': ('ModifiedNewton', '-initial'), 'KrylovNewton': ('KrylovNewton',),
            'NewtonLineSearch': ('NewtonLineSearch', 0.8), 'BFGS': ('BFGS',), 'Broyden': ('Broyden',)}.get(name, ('Newton',))


def set_algorithm():
    ops.algorithm(*algo_args(SOLV.get('algorithm', 'Newton')))


def set_test(max_iter=None, relax=1):
    n = int(max_iter if max_iter is not None else SOLV.get('maxIter', 50))
    ops.test(SOLV.get('test', 'NormDispIncr'), float(SOLV.get('tol', 1e-6)) * relax, n, 0)


def solver_common(max_iter=None):
    """constraints, numberer, system, test, algorithm as chosen in Solver Settings."""
    set_constraints()
    ops.numberer(SOLV.get('numberer', 'RCM'))
    set_system()
    set_test(max_iter)
    set_algorithm()


def set_th_integrator():
    it = SOLV.get('thIntegrator', 'Newmark')
    if it == 'HHT':
        ops.integrator('HHT', float(SOLV.get('alphaHHT', 0.9)))
    elif it == 'GeneralizedAlpha':
        r = float(SOLV.get('rhoInf', 0.8))           # Chung & Hulbert (1993): alphaM = (2-r)/(1+r), alphaF = 1/(1+r)
        ops.integrator('GeneralizedAlpha', (2.0 - r) / (1.0 + r), 1.0 / (1.0 + r))
    elif it == 'TRBDF2':
        ops.integrator('TRBDF2')
    else:
        ops.integrator('Newmark', float(SOLV.get('gamma', 0.5)), float(SOLV.get('beta', 0.25)))


ALGOS = [algo_args(SOLV.get('algorithm', 'Newton'))] + [a for a in [('Newton',), ('ModifiedNewton', '-initial'), ('KrylovNewton',), ('NewtonLineSearch', 0.8), ('BFGS',)]
                                                       if a != algo_args(SOLV.get('algorithm', 'Newton'))]
if not SOLV.get('fallback', True):
    ALGOS = ALGOS[:1]


def static_setup(dlam):
    ops.wipeAnalysis()
    solver_common()
    ops.integrator('LoadControl', dlam)
    ops.analysis('Static')


CONV = []  # per analysis step: [iterations, last residual norm, how it converged (0 Newton, 1..k other algorithm, 9 substeps, -1 failed)]


def conv_info():
    it, nr = 0, 0.0
    try:
        it = int(ops.testIter())
    except Exception:
        pass
    try:
        ns = list(ops.testNorm())
        nr = float(ns[-1]) if ns else 0.0
    except Exception:
        pass
    return it, nr


def try_step(dt=None, substep_fn=None):
    ok = ops.analyze(1) if dt is None else ops.analyze(1, dt)
    if ok == 0:
        CONV.append(list(conv_info()) + [0])
        return 0
    for k, a in enumerate(ALGOS[1:], 1):
        ops.algorithm(*a)
        ok = ops.analyze(1) if dt is None else ops.analyze(1, dt)
        if ok == 0:
            CONV.append(list(conv_info()) + [k])
            set_algorithm()
            return 0
    set_algorithm()
    if substep_fn:
        ok = substep_fn()
    CONV.append(list(conv_info()) + [9 if ok == 0 else -1])
    return ok


def step_algos(do):
    """one (sub)step: the chosen algorithm first, then the fallbacks"""
    ok = do()
    if ok == 0:
        return 0
    for a in ALGOS[1:]:
        ops.algorithm(*a)
        ok = do()
        if ok == 0:
            set_algorithm()
            return 0
    set_algorithm()
    return ok


def adaptive_substeps(remaining, advance, divs):
    """Finish a failed step with smaller sub-steps: divs = successive subdivisions of what is left (e.g. 5, 25, 125);
    if all fail, the same again with the convergence tolerance relaxed 10x and 100x (restored afterwards).
    remaining(): rest of the step (time or control displacement, signed); advance(h): analyse one sub-step of size h."""
    total = remaining()
    if abs(total) < 1e-14:
        return 0
    for relax in (1, 10, 100):
        if relax > 1:
            set_test(2 * int(SOLV.get('maxIter', 50)), relax)
        for div in divs:
            h0 = remaining() / div
            if abs(h0) < 1e-14:
                break
            ok = 0
            while abs(remaining()) > abs(h0) * 1e-6:
                rem = remaining()
                h = rem if abs(rem) < abs(h0) * 1.0001 else h0
                ok = step_algos(lambda: advance(h))
                if ok != 0:
                    break
            if ok == 0:
                if relax > 1:
                    set_test()
                    log('  ! step completed with tolerance x%d' % relax)
                return 0
    set_test()
    return -1


_ts = [0]


def new_tag():
    _ts[0] += 1
    return _ts[0]


ELE_NODES = {e['tag']: e['nodes'] for e in m['elements']}


def apply_patterns(items, zband=None, skip=None):
    """zband=(z0, z1): only loads on nodes / elements whose top is in (z0, z1] (staged construction).
    skip: element tags (to be removed later) whose member loads are applied as nodal loads at their ends instead —
    an element load would keep a pointer to a removed element (axial part along the member; transverse parts are lumped too)."""
    ts, pt = new_tag(), new_tag()
    ops.timeSeries('Linear', ts)
    ops.pattern('Plain', pt, ts)
    for it in items:
        p = m['patterns'].get(it['pat'])
        sf = float(it.get('sf', 1))
        if not p:
            log('  ! pattern not found', it['pat'])
            continue
        for t, F in p['nodal'].items():
            if zband and not (zband[0] + 1e-6 < NODE_XYZ[int(t)][2] <= zband[1] + 1e-6):
                continue
            ops.load(int(t), *[sf * v for v in F])
        for e, wy, wz, wx in p['ele']:
            if zband and not (zband[0] + 1e-6 < ELE_TOP.get(e, 0.0) <= zband[1] + 1e-6):
                continue
            if skip and e in skip:
                a_, b_ = ELE_NODES[e][0], ELE_NODES[e][1]
                pa, pb = NODE_XYZ[a_], NODE_XYZ[b_]
                d_ = [pb[k] - pa[k] for k in range(3)]
                L_ = math.sqrt(sum(v * v for v in d_)) or 1.0
                ex = [v / L_ for v in d_]
                fr = next((f_ for f_ in m['frames'] if f_['tag'] == e), None)
                ax = (fr or {}).get('axes') or {}
                ey, ez = ax.get('y', [0.0, 0.0, 0.0]), ax.get('z', [0.0, 0.0, 0.0])
                F = [sf * L_ / 2 * (wx * ex[k] + wy * ey[k] + wz * ez[k]) for k in range(3)]
                for nd in (a_, b_):
                    ops.load(nd, F[0], F[1], F[2], 0.0, 0.0, 0.0)
                continue
            ops.eleLoad('-ele', e, '-type', '-beamUniform', sf * wy, sf * wz, sf * wx)
            w = ELW.setdefault(e, [0.0, 0.0, 0.0])
            w[0] += sf * wy; w[1] += sf * wz; w[2] += sf * wx
    return pt


def run_static_loads(items, nsteps, rec=None, skip=None):
    apply_patterns(items, skip=skip)
    nsteps = max(1, int(nsteps))
    static_setup(1.0 / nsteps)
    for k in range(nsteps):
        def sub():
            ops.integrator('LoadControl', 1.0 / nsteps / 10)
            r = ops.analyze(10)
            ops.integrator('LoadControl', 1.0 / nsteps)
            return r
        if try_step(substep_fn=sub) != 0:
            return False, 'no convergence at step %d/%d' % (k + 1, nsteps)
        if rec:
            rec.step(k, (k + 1) / nsteps)
    return True, 'ok'


def run_prev(name, seen=None):
    """Run a prerequisite (gravity) case in place, then hold its loads constant."""
    seen = seen or set()
    if not name or name in seen:
        return True
    seen.add(name)
    c = CASES.get(name)
    if not c:
        log('  ! initial case not found:', name)
        return False
    if c.get('prev'):
        run_prev(c['prev'], seen)
    if c['type'] in ('LinearStatic', 'NonlinearStatic'):
        ok, msg = run_static_loads(c.get('loads', []), c.get('steps', 1) if c['type'] == 'NonlinearStatic' else 1)
        ops.loadConst('-time', 0.0)
        log('  - initial state', name, ':', msg)
        return ok
    log('  ! case awal harus LinearStatic/NonlinearStatic:', name)
    return False


# ------------------------------------------------------------------ results
# ---- story shear: cut every story at mid-height and sum the element end forces of the nodes above the cut
CUTS = []
for _k in range(1, len(STORIES)):
    _zc = 0.5 * (STORIES[_k - 1]['z'] + STORIES[_k]['z'])
    _els = []
    for _e in m['elements']:
        _zs = [COORD[n][2] for n in _e['nodes']]
        if min(_zs) < _zc < max(_zs):
            _els.append((_e['tag'], [i for i, z in enumerate(_zs) if z > _zc], len(_zs)))
    CUTS.append({'name': STORIES[_k]['name'], 'eles': _els})


def story_shears():
    out = {}
    for c in CUTS:
        vx = vy = 0.0
        for e, idx, nn in c['eles']:
            try:
                f = list(ops.eleResponse(e, 'forces'))
            except Exception:
                f = []
            if len(f) < 6 * nn:
                continue
            for i in idx:
                vx += f[6 * i]
                vy += f[6 * i + 1]
        out[c['name']] = (vx, vy)
    return out


W_TOTAL = sum(MASSES.values()) * G
H_TOTAL = (max(s['z'] for s in STORIES) - min(s['z'] for s in STORIES)) if STORIES else 1.0


def story_disp(st, d):
    try:
        return _story_disp(st, d)
    except Exception:
        return 0.0


def _story_disp(st, d):
    if st.get('master'):
        return ops.nodeDisp(st['master'], d + 1)
    ns = st['nodes']
    if not ns:
        return 0.0
    return sum(ops.nodeDisp(t, d + 1) for t in ns) / len(ns)


def stations(f, w, L):
    """Internal forces N,V2,V3,T,M2,M3 at NST stations from end forces f (localForce) and uniform load w."""
    wy, wz, wx = w
    out = []
    xs = [L * k / (NST - 1) for k in range(NST)]
    out += [-(f[0] + wx * x) for x in xs]                       # N  (tension +)
    out += [-(f[1] + wy * x) for x in xs]                       # V2
    out += [-(f[2] + wz * x) for x in xs]                       # V3
    out += [-f[3] for x in xs]                                  # T
    out += [-f[4] - x * f[2] - wz * x * x / 2 for x in xs]      # M2
    out += [-f[5] + x * f[1] + wy * x * x / 2 for x in xs]      # M3
    return [rnd(v) for v in out]


def frame_forces(e):
    if e in TRUSS:
        try:
            n_ = list(ops.eleResponse(e, 'axialForce'))[0]
        except Exception:
            n_ = 0.0
        return [rnd(n_)] * NST + [0.0] * (5 * NST)
    try:
        f = ops.eleResponse(e, 'localForce')
    except Exception:
        f = [0.0] * 12
    if not f or len(f) < 12:
        f = [0.0] * 12
    return stations(f, ELW.get(e, (0.0, 0.0, 0.0)), FLEN.get(e, 1.0))


SHELL_PROP = {s['tag']: s for s in m['shells'] if s.get('tag')}
STRAIN_SRC = {'src': 'element'}
BUILD_CHECK = []


def shell_results():
    """Per shell element: mean generalized stresses (N11 N22 N12 M11 M22 M12 Q13 Q23) and strains (8).
    The 'stresses' response of OpenSees shells returns these 8 resultants per Gauss point. Where an element
    has no 'strains' response (e.g. ShellDKGT) the generalized strains are recovered from the resultants
    with the elastic section constants (flagged in the results as strainSource = 'elastic')."""
    out = {}
    for e in SHELL_TAGS:
        vals = []
        for key in ('stresses', 'strains'):
            try:
                r = list(ops.eleResponse(e, key))
            except Exception:
                r = []
            ng = len(r) // 8
            vals += [sum(r[g * 8 + k] for g in range(ng)) / ng if ng else None for k in range(8)]
        if vals[8] is None:
            sp = SHELL_PROP.get(e, {})
            E, nu, t = sp.get('E', 3e7), sp.get('nu', 0.2), sp.get('t', 0.2)
            N1, N2, N3, M1, M2, M3 = [v or 0.0 for v in vals[:6]]
            Et, D = E * t, E * t ** 3 / 12.0
            vals[8:] = [(N1 - nu * N2) / Et, (N2 - nu * N1) / Et, 2 * (1 + nu) * N3 / Et,
                        (M1 - nu * M2) / D, (M2 - nu * M1) / D, 2 * (1 + nu) * M3 / D, 0.0, 0.0]
            STRAIN_SRC['src'] = 'elastic'
        out[e] = [rnd(v or 0.0, 5) for v in vals]
    return out


SHELL_COV = 0.04


def shell_compact(r, t):
    """N11 N22 N12 M11 M22 M12 + max principal strain and its angle on the +z and -z faces."""
    out = r[:6]
    for z in (t / 2, -t / 2):
        ex, ey, gxy = r[8] + z * r[11], r[9] + z * r[12], r[10] + z * r[13]
        c, R = (ex + ey) / 2, math.hypot((ex - ey) / 2, gxy / 2)
        out = out + [c + R]
    for z in (t / 2, -t / 2):
        ex, ey, gxy = r[8] + z * r[11], r[9] + z * r[12], r[10] + z * r[13]
        out = out + [0.5 * math.atan2(gxy, ex - ey)]
    # max tensile strain along the (local 1 / local 2) bar directions at the two bar layers (cover = SHELL_COV)
    zc = max(0.0, t / 2 - SHELL_COV)
    es = max(r[8] + z * r[11] for z in (zc, -zc))
    es = max(es, max(r[9] + z * r[12] for z in (zc, -zc)))
    out = out + [es]
    return [rnd(v, 5) if i == 10 else rnd(v, 4) for i, v in enumerate(out)]


def fiber_results():
    """Per fiber element & integration point: strain at the 4 faces (+y,-y,+z,-z) and max/min rebar strain."""
    out = {}
    for e, npi in FIBER.items():
        sp = SECPOST.get(FSEC.get(e), {})
        hy, bz, bars = sp.get('hy', 0.2), sp.get('bz', 0.2), sp.get('bars', [])
        row = []
        for ip in range(1, npi + 1):
            try:
                d = list(ops.eleResponse(e, 'section', str(ip), 'deformation'))
            except Exception:
                d = []
            if len(d) < 3:
                row += [0.0] * 6
                continue
            eps, kz, ky = d[0], d[1], d[2]
            fac = [eps - hy * kz, eps + hy * kz, eps + bz * ky, eps - bz * ky]
            es = [eps - y * kz + z * ky for y, z in bars] or [eps]
            row += [rnd(v, 5) for v in fac] + [rnd(max(es), 5), rnd(min(es), 5)]
        out[e] = row
    return out


def hinge_state():
    """Signed plastic rotation and the governing end moment of every hinge (for M–θp loops, energy and damage index)."""
    out, pdc, lfc = [], {}, {}
    for hg in HINGES:
        tp, mo = 0.0, 0.0
        try:
            e = hg['ele']
            if e not in lfc:
                lfc[e] = list(ops.eleResponse(e, 'localForce'))
            lf = lfc[e]
            o = 0 if hg['end'] == 'i' else 6
            mz, my = (lf[o + 5], lf[o + 4]) if len(lf) >= 12 else (0.0, 0.0)
            if hg['kind'] == 'fiber':
                if e not in pdc:
                    pdc[e] = list(ops.eleResponse(e, 'plasticDeformation'))
                pd = pdc[e]
                if len(pd) >= 5:
                    a, b = (pd[1], pd[3]) if hg['end'] == 'i' else (pd[2], pd[4])
                    tp, mo = (a, mz) if abs(a) >= abs(b) else (b, my)
                elif len(pd) >= 3:
                    tp, mo = (pd[1] if hg['end'] == 'i' else pd[2]), mz
            elif hg.get('zl'):
                d = list(ops.eleResponse(hg['zl'], 'deformation'))
                best = 0.0
                for k, mm_ in ((0, mz), (1, my)):
                    ix, k0 = hg['idx'][k], hg['K0'][k]
                    if k0 and ix < len(d):
                        th = d[ix] - (math.copysign(abs(mm_), d[ix]) / k0)
                        if abs(th) > abs(best) or best == 0.0:
                            best, mo = th, math.copysign(abs(mm_), d[ix])
                tp = best
        except Exception:
            pass
        out.append((tp, mo))
    return out


HYIELD = {}  # (element, end) -> 'plasticDeformation' value at the first steel yield (the cracking part), cleared in build()


def end_yield_ratio(e, end):
    """max |steel strain| / eps_y in the end section of a fiber element (plane sections: rebar for RC,
    extreme fibres for steel). None when the section has no yield data."""
    sp = SECPOST.get(FSEC.get(e), {})
    fy, Es = sp.get('fy', 0), sp.get('Es', 0)
    if not fy or not Es:
        return None
    ip = 1 if end == 'i' else FIBER.get(e, 5)
    d = list(ops.eleResponse(e, 'section', str(ip), 'deformation'))
    if len(d) < 3:
        return None
    eps, kz, ky = d[0], d[1], d[2]
    bars = sp.get('bars') or []
    if bars:
        es = max(abs(eps - y * kz + z * ky) for y, z in bars)
    else:
        hy, bz = sp.get('hy', 0.2), sp.get('bz', 0.2)
        es = max(abs(eps + a * hy * kz + b * bz * ky) for a in (-1, 1) for b in (-1, 1))
    return es / (fy / Es)


def hinge_rot():
    """Plastic rotation of every hinge (rad, absolute).
    fiber: forceBeamColumn 'plasticDeformation' (basic plastic deformations; 3D order eps, thz_i, thz_j, thy_i, thy_j, twist).
    lumped: zeroLength rotation minus the elastic part M/K0, M = local end moment of the adjacent elastic element."""
    out, pdc, lfc = [], {}, {}
    for hg in HINGES:
        v = 0.0
        try:
            if hg['kind'] == 'fiber':
                e = hg['ele']
                if e not in pdc:
                    pdc[e] = list(ops.eleResponse(e, 'plasticDeformation'))
                pd = pdc[e]
                if len(pd) >= 5:
                    v = max(abs(pd[1]), abs(pd[3])) if hg['end'] == 'i' else max(abs(pd[2]), abs(pd[4]))
                elif len(pd) >= 3:
                    v = abs(pd[1] if hg['end'] == 'i' else pd[2])
                # 'plasticDeformation' = total - initial-elastic deformation, so in RC it also contains CRACKING.
                # A hinge counts as yielded (B) only once the steel in the end section reaches eps_y; the rotation
                # accumulated before that (cracking) is subtracted from theta_p used for IO / LS / CP.
                key = (e, hg['end'])
                if key not in HYIELD:
                    r_ = end_yield_ratio(e, hg['end'])
                    if r_ is not None:
                        if r_ >= 1.0:
                            HYIELD[key] = v
                        else:
                            v = 0.0
                if key in HYIELD:
                    v = max(YIELD_TOL, v - HYIELD[key])
            elif hg.get('zl'):
                d = list(ops.eleResponse(hg['zl'], 'deformation'))
                e = hg['ele']
                if e not in lfc:
                    lfc[e] = list(ops.eleResponse(e, 'localForce'))
                lf = lfc[e]
                o = 0 if hg['end'] == 'i' else 6
                mz, my = (abs(lf[o + 5]), abs(lf[o + 4])) if len(lf) >= 12 else (0.0, 0.0)
                vals = []
                for k, mm in ((0, mz), (1, my)):
                    ix, k0 = hg['idx'][k], hg['K0'][k]
                    if k0 and ix < len(d):
                        vals.append(max(0.0, abs(d[ix]) - mm / k0))
                v = max(vals) if vals else 0.0
        except Exception:
            v = 0.0
        out.append(v)
    return out


def infill_strain():
    """Axial strain of each infill strut from the end-node displacements (negative = shortening)."""
    out = []
    for s in INFILLS:
        try:
            ci, cj = NODE_XYZ[s['i']], NODE_XYZ[s['j']]
            ui, uj = ops.nodeDisp(s['i']), ops.nodeDisp(s['j'])
            L = s['L']
            e = [(cj[k] - ci[k]) / L for k in range(3)]
            out.append(sum((uj[k] - ui[k]) * e[k] for k in range(3)) / L)
        except Exception:
            out.append(0.0)
    return out


def hinge_level(tp, ac):
    lv, best = 'A', -1.0
    for k, th in (('B', YIELD_TOL), ('IO', ac.get('IO')), ('LS', ac.get('LS')), ('CP', ac.get('CP')), ('C', ac.get('a')), ('E', ac.get('b'))):
        if th and th > 0 and tp >= th and th >= best:
            lv, best = k, th
    return lv


def spring_state():
    """Per shear spring: [column drift 2, column drift 3, spring deformation 2, spring deformation 3] (drift = relative
    displacement of the column end joints / L in the global direction of local 2 / 3); per joint spring: |joint shear angle| (rad)."""
    sh, jt = [], []
    for s in SHSPR:
        try:
            ui, uj, ud = ops.nodeDisp(s['ni']), ops.nodeDisp(s['nj']), ops.nodeDisp(s['dup'])
            sh.append([abs(uj[s['g2']] - ui[s['g2']]) / s['L'], abs(uj[s['g3']] - ui[s['g3']]) / s['L'], abs(uj[s['g2']] - ud[s['g2']]), abs(uj[s['g3']] - ud[s['g3']])])
        except Exception:
            sh.append([0.0, 0.0, 0.0, 0.0])
    for j in JTSPR:
        try:
            jt.append(abs(ops.nodeDisp(j['dup'], j['dof']) - ops.nodeDisp(j['node'], j['dof'])))
        except Exception:
            jt.append(0.0)
    return sh, jt


def base_vec():
    ops.reactions()
    return [-sum(ops.nodeReaction(t, k + 1) for t in BASE_NODES) for k in range(3)]


class Rec:
    """Load-step snapshots (deformed shape, shell & fiber state) and monitor histories, like ATENA steps/monitors."""
    def __init__(self, n, xname):
        self.n, self.every, self.xname = n, max(1, n // SNAPS), xname
        self.severy = max(1, n // 1500)
        self.c0 = len(CONV)
        self.snaps = []
        self.mon = {'xname': xname, 'x': [0.0], 'V': [[0.0, 0.0, 0.0]], 'series': {mo['name']: [0.0] for mo in MON}, 'dof': {mo['name']: mo['dof'] for mo in MON},
                    'stories': {s['name']: {k: [0.0] for k in ('ux', 'uy', 'dx', 'dy', 'vx', 'vy')} for s in STORIES}}
        if INFILLS:
            self.imin = [0.0] * len(INFILLS)
        self.cmx, self.cmn = {}, {}
        if BRBS:
            self.brb = [[0.0, 0.0] for _ in BRBS]
        if EBFL:
            self.lnk = [0.0] * len(EBFL)
        if SHSPR or JTSPR:
            self.shmax, self.jtmax = [[0.0] * 4 for _ in SHSPR], [0.0] * len(JTSPR)
            self.mon['springFirst'] = {}
        if HINGES:
            self.hevery = max(1, n // 400)
            self.mon['hingeHist'] = {'i': [0], 'tp': [[0.0] * len(HINGES)], 'M': [[0.0] * len(HINGES)]}
            self.mon['hinge'] = {lv: [0] for lv in HLEV}
            self.mon['hinge']['A'] = [len(HINGES)]
            self.mon['hingeFirst'] = {}
            self.hmax = [0.0] * len(HINGES)

    def step(self, k, x):
        progress(k, self.n)
        if SCUTS:  # envelope of the section cut / pier / spandrel forces over the steps
            for kk, v in cut_forces().items():
                a, b = self.cmx.get(kk), self.cmn.get(kk)
                self.cmx[kk] = v if a is None else [max(p, q) for p, q in zip(a, v)]
                self.cmn[kk] = v if b is None else [min(p, q) for p, q in zip(b, v)]
        V = base_vec()
        self.mon['x'].append(rnd(x))
        self.mon['V'].append([rnd(v) for v in V])
        if any(mo.get('type') == 'loadcell' for mo in MON):
            ops.reactions()
        for mo in MON:
            self.mon['series'][mo['name']].append(rnd(mon_value(mo)))
        top = None
        for row in story_table():
            ss = self.mon['stories'][row['name']]
            for key, src in (('ux', 'ux'), ('uy', 'uy'), ('dx', 'driftX'), ('dy', 'driftY'), ('vx', 'vx'), ('vy', 'vy')):
                ss[key].append(row[src])
            top = row
        # live chart in the GUI: control variable, roof displacement and base shear (about 1500 points per case)
        if (k + 1) % self.severy == 0 or k == self.n - 1:
            print('@@S ' + json.dumps({'c': PROG['case'], 'k': k + 1, 'x': rnd(x), 'ux': top['ux'] if top else 0.0, 'uy': top['uy'] if top else 0.0,
                                       'vx': rnd(V[0]), 'vy': rnd(V[1]), 'it': CONV[-1][0] if CONV else 0, 'hw': CONV[-1][2] if CONV else 0}), flush=True)
        if BRBS:
            for b, mm in zip(BRBS, self.brb):
                try:
                    ui, uj = ops.nodeDisp(b['ni']), ops.nodeDisp(b['nj'])
                    d = sum((uj[k] - ui[k]) * b['ux'][k] for k in range(3))
                    mm[0], mm[1] = max(mm[0], d), min(mm[1], d)
                except Exception:
                    pass
        if EBFL:
            for q, l in enumerate(EBFL):
                try:
                    ua, ub = ops.nodeDisp(l['node']), ops.nodeDisp(l['dup'])
                    self.lnk[q] = max(self.lnk[q], abs(sum((ub[k] - ua[k]) * l['uy'][k] for k in range(3))) / l['e'])
                except Exception:
                    pass
        if SHSPR or JTSPR:
            sh, jt = spring_state()
            self.shmax = [[max(a, b) for a, b in zip(p, q)] for p, q in zip(self.shmax, sh)]
            self.jtmax = [max(a, b) for a, b in zip(self.jtmax, jt)]
            sf = self.mon['springFirst']
            # shear failure: the spring passes the end of its plateau, or the column drift passes the Elwood & Moehle shear-failure drift
            # (the total-drift criterion of the model); axial failure only after shear failure (envelope values, so the order holds)
            shf = [p[2] > s['e2'][0] or p[3] > s['e2'][1] or p[0] > s['drift2'] or p[1] > s['drift3'] for p, s in zip(self.shmax, SHSPR)]
            ev = {'shear': any(shf),
                  'axial': any(f and (p[0] > s['adrift2'] or p[1] > s['adrift3']) for f, p, s in zip(shf, self.shmax, SHSPR)),
                  'joint': any(v > j['gFail'] for v, j in zip(jt, JTSPR))}
            for key, hit in ev.items():
                if hit and key not in sf:
                    sf[key] = {'x': rnd(x), 'i': len(self.mon['x']) - 1}
                    log('  %s failure first reached at %s = %s' % (key, self.xname, rnd(x)))
        hp, inf = None, None
        if INFILLS:
            inf = infill_strain()
            self.imin = [min(a, b) for a, b in zip(self.imin, inf)]
        if HINGES:
            if (k + 1) % self.hevery == 0 or k == self.n - 1:
                hs = hinge_state()
                hh = self.mon['hingeHist']
                hh['i'].append(len(self.mon['x']) - 1)
                hh['tp'].append([rnd(a, 4) for a, b in hs])
                hh['M'].append([rnd(b, 4) for a, b in hs])
            hp = hinge_rot()
            self.hmax = [max(a, b) for a, b in zip(self.hmax, hp)]
            cnt = {lv: 0 for lv in HLEV}
            for v, hg in zip(hp, HINGES):
                lv = hinge_level(v, hg['ac'])
                cnt[lv] += 1
            for lv in HLEV:
                self.mon['hinge'][lv].append(cnt[lv])
            # first time any hinge reaches B / IO / LS / CP / C / E (the capacity-curve markers)
            reached = set(hinge_level(v, hg['ac']) for v, hg in zip(self.hmax, HINGES))
            order = HLEV[1:]
            top = max([order.index(x) for x in reached if x in order], default=-1)
            for i in range(top + 1):
                if order[i] not in self.mon['hingeFirst']:
                    self.mon['hingeFirst'][order[i]] = {'x': rnd(x), 'i': len(self.mon['x']) - 1}
        if (k + 1) % self.every == 0 or k == self.n - 1:
            # compact arrays aligned with NODE_TAGS / SHELL_TAGS / FIBER_TAGS (see 'order' in the results file)
            sr, fr = shell_results(), fiber_results()
            self.snaps.append({'step': k + 1, 'x': rnd(x), 'V': [rnd(v) for v in V],
                               'disp': [rnd(v, 4) for t in NODE_TAGS for v in ops.nodeDisp(t)[:3]],
                               'shell': [v for t in SHELL_TAGS for v in shell_compact(sr[t], SHELL_T[t])],
                               'fib': [rnd(v, 4) for t in FIBER_TAGS for v in fr[t]],
                               'hp': [rnd(v, 4) for v in (hp or [])],
                               'inf': [rnd(v, 4) for v in (inf or [])],
                               'mv': mvlem_results() if MVLEM else [],
                               'frc': [round(v, 2) for e in FRAME_TAGS for v in frame_forces(e)]})  # N V2 V3 T M2 M3 at NST stations, per frame
            if len(self.snaps) == 1 and self.n > 1:
                # size budget for the stored steps (results file must stay loadable in the GUI): with a large fiber model one
                # snapshot can be ~0.5 MB, so 300 snapshots per case would give a 150+ MB file. Limit to SNAP_MB per case.
                sz = len(json.dumps(self.snaps[0])) + 1
                nmax = max(10, int(SNAP_MB * 1e6 / sz))
                if self.n // self.every > nmax:
                    self.every = max(self.every, -(-self.n // nmax))
                    log('  stored steps limited to about %d (snapshot %.2f MB, budget %d MB per case, see Analysis Options)' % (self.n // self.every, sz / 1e6, SNAP_MB))

    def out(self):
        o = {'snaps': self.snaps, 'mon': self.mon}
        if self.cmx:
            o['cuts'] = {'max': self.cmx, 'min': self.cmn}
        cv = CONV[self.c0:]
        o['conv'] = {'it': [c[0] for c in cv], 'norm': [float('%.3e' % c[1]) for c in cv], 'how': [c[2] for c in cv],
                     'algos': [' '.join(str(x) for x in a) for a in ALGOS]}
        if HINGES:
            o['hingeMax'] = [rnd(v, 4) for v in self.hmax]
        if INFILLS:
            o['infMin'] = [rnd(v, 4) for v in self.imin]
        if EBFL:
            o['linkRot'] = [rnd(v, 6) for v in self.lnk]
        if BRBS:
            o['brbDef'] = [[rnd(a, 6), rnd(b, 6)] for a, b in self.brb]
        if SHSPR or JTSPR:
            o['springMax'] = {'shear': [[rnd(v, 6) for v in p] for p in self.shmax], 'joint': [rnd(v, 6) for v in self.jtmax]}
        return o


def present_nodes():
    try:
        return set(ops.getNodeTags())
    except Exception:
        return set(NODE_TAGS)


def mvlem_results():
    """Per MVLEM_3D wall panel: max and min vertical macro-fiber strain ('Fiber_Strain')."""
    out = []
    for w in MVLEM:
        try:
            if w.get('sfi'):   # SFI_MVLEM_3D: vertical strain εy of each RC panel (FSAM panel_strain = εx, εy, γxy)
                f = [list(ops.eleResponse(w['tag'], 'RCPanel', k, 'panel_strain'))[1] for k in range(1, w['m'] + 1)]
            else:
                f = list(ops.eleResponse(w['tag'], 'Fiber_Strain'))
        except Exception:
            f = []
        out.append([rnd(max(f), 5), rnd(min(f), 5)] if f else [0.0, 0.0])
    return out


def cut_key(ct):
    return ct['name'] + ('|' + ct['story'] if ct.get('story') else '') + ('|' + ct['loc'] if ct.get('loc') else '')


def cut_forces():
    """Resultant of the element resisting forces at the joints on the cut plane (elements on the + side of the plane):
    the action of the other side on this part. Local: P = F·n_out (+ tension, n_out = -n), V2 = F·e2, V3 = F·e3, T = M·n_out,
    M2 = M·e2, M3 = M·e3 (moments about the centroid c of the cut joints); then FX FY FZ MX MY MZ (global)."""
    out = {}
    for ct in SCUTS:
        n, p, c, e2, e3 = ct['n'], ct['p'], ct['c'], ct['e2'], ct['e3']
        F, Mo = [0.0, 0.0, 0.0], [0.0, 0.0, 0.0]
        for ele in ct['eles']:
            try:
                nodes = ops.eleNodes(ele)
                f = ops.eleForce(ele)
            except Exception:
                continue
            if not nodes or not f:
                continue
            nd = len(f) // len(nodes)
            for k, t in enumerate(nodes):
                x = ops.nodeCoord(t)
                if abs(sum((x[i] - p[i]) * n[i] for i in range(3))) > 1e-3:
                    continue
                fk = f[k * nd:k * nd + 3]
                r = [x[i] - c[i] for i in range(3)]
                F = [F[i] + fk[i] for i in range(3)]
                Mo[0] += r[1] * fk[2] - r[2] * fk[1]
                Mo[1] += r[2] * fk[0] - r[0] * fk[2]
                Mo[2] += r[0] * fk[1] - r[1] * fk[0]
                if nd >= 6:
                    Mo = [Mo[i] + f[k * nd + 3 + i] for i in range(3)]
        no = [-v for v in n]
        dt = lambda a, b: a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
        out[cut_key(ct)] = [rnd(v) for v in (dt(F, no), dt(F, e2), dt(F, e3), dt(Mo, no), dt(Mo, e2), dt(Mo, e3))] + [rnd(v) for v in F + Mo]
    return out


def collect():
    ops.reactions()
    pn = present_nodes()
    z6 = [0.0] * 6
    disp = {t: ([rnd(v) for v in ops.nodeDisp(t)] if t in pn else z6) for t in NODE_TAGS}
    reac = {t: ([rnd(v) for v in ops.nodeReaction(t)] if t in pn else z6) for t in BASE_NODES}
    forces = {e: frame_forces(e) for e in FRAME_TAGS}
    links = {}
    for e in LINK_TAGS:
        try:
            links[e] = [rnd(v) for v in ops.eleResponse(e, 'basicForce')]
        except Exception:
            links[e] = []
    base = [rnd(-sum(reac[t][k] for t in reac)) for k in range(6)]
    return {'disp': disp, 'reac': reac, 'forces': forces, 'links': links, 'base': base, 'stories': story_table(),
            'shell': shell_results(), 'fib': fiber_results(), 'hinge': [rnd(v, 4) for v in hinge_rot()] if HINGES else [],
            'inf': [rnd(v, 4) for v in infill_strain()] if INFILLS else [],
            'mvlem': mvlem_results() if MVLEM else [], 'cuts': cut_forces() if SCUTS else {}}


def story_table():
    rows, prev = [], None
    sv = story_shears()
    for st in STORIES:
        ux, uy = story_disp(st, 0), story_disp(st, 1)
        v = sv.get(st['name'], (0.0, 0.0))
        row = {'name': st['name'], 'z': st['z'], 'ux': rnd(ux), 'uy': rnd(uy), 'driftX': 0.0, 'driftY': 0.0, 'vx': rnd(v[0]), 'vy': rnd(v[1])}
        if prev is not None:
            h = st['z'] - prev['z']
            if h > 0:
                row['driftX'] = rnd((ux - prev['ux']) / h)
                row['driftY'] = rnd((uy - prev['uy']) / h)
        rows.append(row)
        prev = row
    return rows


def as_env(r, envelope=False):
    """Store result as max/min pair (envelope for RS = +/-)."""
    out = {'type': 'env', 'fib': r.get('fib', {}), 'hinge': r.get('hinge', []), 'inf': r.get('inf', []), 'mvlem': r.get('mvlem', [])}
    for key in ('disp', 'reac', 'forces', 'links', 'shell', 'cuts'):
        mx = r.get(key, {})
        if envelope:
            out[key] = {'max': mx, 'min': {k: [-abs(v) for v in vs] for k, vs in mx.items()}}
        else:
            out[key] = {'max': mx}          # min == max for a single state (not stored twice)
    if envelope:
        out['base'] = {'max': r['base'], 'min': [-abs(v) for v in r['base']]}
    else:
        out['base'] = {'max': r['base']}
    out['stories'] = r.get('stories', [])
    return out


# ------------------------------------------------------------------ eigen
def do_eigen(n):
    n = max(1, int(n))
    lam = None
    for args in ((n,), ('-genBandArpack', n), ('-fullGenLapack', n)):
        try:
            lam = ops.eigen(*args)
            if lam and all(l > 0 for l in lam):
                break
        except Exception as e:
            log('  ! eigen', args, e)
    if not lam:
        raise RuntimeError('eigen failed')
    # fewer dynamic DOFs (masses) than requested modes: fullGenLapack returns infinite / undetermined eigenvalues for the rest
    good = [l for l in lam if math.isfinite(l) and 0 < l < 1e30]
    if len(good) < len(lam):
        log('  eigen: %d of %d modes kept (the others are infinite or zero: the model has fewer mass DOFs than modes requested)' % (len(good), len(lam)))
        lam = good
    if not lam:
        raise RuntimeError('eigen failed: no finite mode')
    modes = []
    mtot = [sum(MASSES.values()) * MDIR[d] for d in range(3)]
    for k, l in enumerate(lam, 1):
        w = math.sqrt(abs(l))
        T = 2 * math.pi / w if w > 0 else 0
        phi = {t: ops.nodeEigenvector(t, k) for t in NODE_TAGS}
        Mn = sum(ms * sum(MDIR[d] * phi[t][d] ** 2 for d in range(3)) for t, ms in MASSES.items())
        L = [sum(ms * MDIR[d] * phi[t][d] for t, ms in MASSES.items()) for d in range(3)]
        meff = [L[d] ** 2 / Mn if Mn > 0 else 0 for d in range(3)]
        ratio = [meff[d] / mtot[d] if mtot[d] > 0 else 0 for d in range(3)]
        modes.append({'mode': k, 'omega': w, 'T': T, 'f': 1 / T if T else 0, 'Mn': Mn, 'L': L, 'Gamma': [L[d] / Mn if Mn else 0 for d in range(3)],
                      'ratio': ratio, 'phi': phi})
    cum = [0, 0, 0]
    for md in modes:
        cum = [cum[d] + md['ratio'][d] for d in range(3)]
        md['cum'] = cum[:]
    return modes


def modes_out(modes):
    out = []
    for md in modes:
        mx = max(max(abs(v) for v in p[:3]) for p in md['phi'].values()) or 1.0
        out.append({'mode': md['mode'], 'T': rnd(md['T']), 'f': rnd(md['f']), 'omega': rnd(md['omega']),
                    'Gx': rnd(md['Gamma'][0], 4), 'Gy': rnd(md['Gamma'][1], 4), 'Gz': rnd(md['Gamma'][2], 4),
                    'Mx': rnd(md['L'][0] ** 2 / md['Mn'] if md['Mn'] else 0, 3), 'My': rnd(md['L'][1] ** 2 / md['Mn'] if md['Mn'] else 0, 3), 'Mz': rnd(md['L'][2] ** 2 / md['Mn'] if md['Mn'] else 0, 3),
                    'Ux': rnd(md['ratio'][0], 4), 'Uy': rnd(md['ratio'][1], 4), 'Uz': rnd(md['ratio'][2], 4),
                    'SumUx': rnd(md['cum'][0], 4), 'SumUy': rnd(md['cum'][1], 4), 'SumUz': rnd(md['cum'][2], 4),
                    'shape': {t: [rnd(v / mx, 5) for v in p[:3]] for t, p in md['phi'].items()}})
    return out


def interp(xs, ys, x):
    if x <= xs[0]:
        return ys[0]
    for i in range(1, len(xs)):
        if x <= xs[i]:
            t = (x - xs[i - 1]) / (xs[i] - xs[i - 1])
            return ys[i - 1] + t * (ys[i] - ys[i - 1])
    return ys[-1]


def interp_dt(vals, dt, t):
    """Linear interpolation in a uniformly sampled record (O(1)); zero after the end."""
    x = t / dt
    i = int(x)
    if i >= len(vals) - 1:
        return vals[-1] if i == len(vals) - 1 else 0.0
    return vals[i] + (x - i) * (vals[i + 1] - vals[i])


# ------------------------------------------------------------------ cases
def add_results(acc, r):
    """Superpose linear results (staged construction): dict-of-lists added elementwise."""
    for key in ('disp', 'reac', 'forces', 'links', 'shell'):
        a, b = acc.setdefault(key, {}), r.get(key, {})
        for k, v in b.items():
            if k in a and len(a[k]) == len(v):
                a[k] = [x + y for x, y in zip(a[k], v)]
            else:
                a[k] = list(v)
    acc['base'] = [x + y for x, y in zip(acc.get('base', [0.0] * 6), r['base'])]
    acc['stories'] = r['stories']
    for key in ('fib', 'hinge', 'inf', 'mvlem'):
        acc[key] = r.get(key, acc.get(key))
    return acc


def case_staged(c):
    """Linear sequential construction (sequential construction): for each story level the structure up
    to that level is analysed under the loads applied at that level only, and the stage results are added. New stories
    therefore start from zero displacement, so the columns of upper stories do not inherit the shortening below."""
    levels = sorted(set(round(s['z'], 6) for s in STORIES))
    acc, prev_z = {}, -1e9
    pd_on, alpha, plev, pd_rows = c.get('stagedPD') in (True, 'ya'), float(c.get('stagedAlpha') or 0.002), {}, []
    for i, z in enumerate(levels):
        build(zmax=z)
        apply_patterns(c.get('loads', []), (prev_z, z))
        static_setup(1.0)
        ok = ops.analyze(1) == 0
        r = collect()
        for key in ('disp',):   # nodes not yet built report nothing; keep stage results only for existing tags
            pass
        add_results(acc, r)
        plev[z] = abs(r['base'][2])
        if pd_on and ok and i > 0:
            pd_rows.append(stage_pdelta(i + 1, z, plev, alpha))
        log('  stage %d/%d: up to z = %.2f m %s' % (i + 1, len(levels), z, 'ok' if ok else 'FAILED'))
        progress(i, len(levels))
        prev_z = z
        if not ok:
            out = as_env(acc)
            out.update({'ok': False, 'msg': 'stage %d failed' % (i + 1)})
            return out
    out = as_env(acc)
    out.update({'ok': True, 'msg': 'linear staged construction, %d stages' % len(levels), 'staged': len(levels)})
    if pd_on:
        out['stagePD'] = {'alpha': alpha, 'stages': pd_rows}
        worst = max([sr[k] for st_ in pd_rows for sr in st_['stories'] for k in ('thx', 'thy')] or [0.0])
        out['msg'] += ', max construction θ = %.3f' % worst
    return out


def stage_pdelta(k, z, plev, alpha):
    """P-Δ of the partly built structure (D7): notional lateral loads Ni = alpha·(gravity of each built level, from the stage
    reactions) on the levels up to z, one direction at a time; story stability coefficient θ = P·Δ / (V·h) with P = gravity
    above the story, V = notional shear, Δ = story drift under the notional loads (first-order, linear). Amplifier 1/(1-θ)."""
    tol = 1e-6
    sts = sorted([s for s in STORIES if s['z'] <= z + tol], key=lambda s: s['z'])
    res = {}
    for d in (0, 1):
        build(zmax=z)
        pres = present_nodes()
        ops.timeSeries('Linear', 9101)
        ops.pattern('Plain', 9101, 9101)
        for zl, P in plev.items():
            if zl > z + tol or P <= 0:
                continue
            nodes = [t for t, ms in MASSES.items() if ms > 0 and t in pres and abs(COORD[t][2] - zl) < 1e-4]
            mt = sum(MASSES[t] for t in nodes)
            for t in nodes:
                f = [0.0] * 6
                f[d] = alpha * P * MASSES[t] / mt
                ops.load(t, *f)
        static_setup(1.0)
        ok = ops.analyze(1) == 0
        res[d] = [story_disp(s, d) if ok else 0.0 for s in sts]
    rows = []
    for j in range(1, len(sts)):
        s0, s1 = sts[j - 1], sts[j]
        h = s1['z'] - s0['z']
        P = sum(v for zl, v in plev.items() if zl > s0['z'] + tol and zl <= z + tol)
        V = alpha * P
        row = {'name': s1['name'], 'h': rnd(h), 'P': rnd(P, 2), 'V': rnd(V, 3)}
        for d, key in ((0, 'x'), (1, 'y')):
            dl = abs(res[d][j] - res[d][j - 1])
            th = P * dl / (V * h) if V > 0 and h > 0 else 0.0
            row['d' + key] = rnd(dl, 7)
            row['th' + key] = rnd(th, 4)
            row['amp' + key] = rnd(1.0 / (1.0 - th), 3) if th < 1 else None
        rows.append(row)
    return {'stage': k, 'z': z, 'stories': rows}


def case_static(c):
    if c.get('staged') in (True, 'ya') and c['type'] == 'LinearStatic':
        return case_staged(c)
    build()
    if c.get('prev'):
        run_prev(c['prev'])
    n = c.get('steps', 1) if c['type'] == 'NonlinearStatic' else 1
    rec = Rec(n, 'load factor λ') if c['type'] == 'NonlinearStatic' else None
    ok, msg = run_static_loads(c.get('loads', []), n, rec)
    r = collect()
    out = as_env(r)
    out.update({'ok': ok, 'msg': msg})
    if rec:
        out.update(rec.out())
    return out


def case_modal(c):
    build()
    if c.get('prev'):
        run_prev(c['prev'])
    modes = do_eigen(c.get('nModes', 12))
    return {'ok': True, 'msg': 'ok', 'modes': modes_out(modes)}


def cqc_rho(wi, wj, z):
    r = wj / wi
    return 8 * z * z * (1 + r) * r ** 1.5 / ((1 - r * r) ** 2 + 4 * z * z * r * (1 + r) ** 2)


def case_rs(c):
    build()
    modes = do_eigen(c.get('nModes', 12))
    f = FUNCS[c['func']]
    d = DIRIDX.get(c.get('dir', 'X'), 0)
    scale = float(c.get('scale', 1.0))
    z = float(c.get('damping', 0.05))
    per = []
    for md in modes:
        Sa = interp(f['T'], f['Sa'], md['T']) * G * scale
        gam = md['Gamma'][d]
        # equivalent static modal forces F = m * phi * Gamma * Sa
        build()
        ts, pt = new_tag(), new_tag()
        ops.timeSeries('Linear', ts)
        ops.pattern('Plain', pt, ts)
        for t, ms in MASSES.items():
            ph = md['phi'][t]
            F = [ms * MDIR[k] * ph[k] * gam * Sa for k in range(3)] + [0, 0, 0]
            if any(abs(v) > 0 for v in F):
                ops.load(t, *F)
        static_setup(1.0)
        ops.algorithm('Linear')
        ops.analyze(1)
        per.append(collect())
    ws = [md['omega'] for md in modes]
    method = c.get('method', 'CQC')

    def comb(vals):
        n = len(vals)
        if method == 'SRSS':
            return math.sqrt(sum(v * v for v in vals))
        s = 0.0
        for i in range(n):
            for j in range(n):
                s += cqc_rho(ws[i], ws[j], z) * vals[i] * vals[j]
        return math.sqrt(abs(s))

    def comb_dict(key):
        out = {}
        for k in per[0][key]:
            L = len(per[0][key][k])
            out[k] = [rnd(comb([p[key][k][i] for p in per])) for i in range(L)]
        return out

    r = {'disp': comb_dict('disp'), 'reac': comb_dict('reac'), 'forces': comb_dict('forces'), 'links': comb_dict('links'), 'shell': comb_dict('shell'), 'cuts': comb_dict('cuts'),
         'base': [rnd(comb([p['base'][i] for p in per])) for i in range(6)]}
    # story table from combined displacement; drift combined modally (not from combined disp)
    rows = []
    for i, st in enumerate(STORIES):
        row = {'name': st['name'], 'z': st['z'],
               'ux': rnd(comb([p['stories'][i]['ux'] for p in per])), 'uy': rnd(comb([p['stories'][i]['uy'] for p in per])),
               'driftX': rnd(comb([p['stories'][i]['driftX'] for p in per])), 'driftY': rnd(comb([p['stories'][i]['driftY'] for p in per])),
               'vx': rnd(comb([p['stories'][i].get('vx', 0) for p in per])), 'vy': rnd(comb([p['stories'][i].get('vy', 0) for p in per]))}
        rows.append(row)
    r['stories'] = rows
    out = as_env(r, envelope=True)
    out.update({'ok': True, 'msg': '%s, %d mode' % (method, len(modes)),
                'modalBase': [rnd(p['base'][d]) for p in per]})
    return out


LOCAL_IDX = {'N': 0, 'V2': 1, 'V3': 2, 'T': 3, 'M2': 4, 'M3': 5}


def mon_value(mo):
    """Value of one monitoring point (laboratory instrument) at the present step. Units: m, rad, kN, kNm, strain, kPa."""
    ty = mo.get('type', 'disp')
    try:
        if ty == 'disp':
            return ops.nodeDisp(mo['tag'], DIRIDX.get(mo['dof'], 0) + 1)
        if ty == 'rot':
            return ops.nodeDisp(mo['tag'], {'RX': 4, 'RY': 5, 'RZ': 6}.get(mo['dof'], 6))
        if ty == 'lvdt':  # change of length between two joints, projected on the gauge direction
            e = mo.get('e', [1, 0, 0])
            return sum((ops.nodeDisp(mo['tag2'], i + 1) - ops.nodeDisp(mo['tag'], i + 1)) * e[i] for i in range(3))
        if ty == 'loadcell':  # sum of the support reactions of the joints (force on the specimen = −reaction)
            k = DIRIDX.get(mo['dof'], 0) + 1 if mo['dof'] in DIRIDX else {'RX': 4, 'RY': 5, 'RZ': 6}.get(mo['dof'], 1)
            return -sum(ops.nodeReaction(t, k) for t in mo.get('tags', [mo['tag']]))
        if ty == 'force':  # element end force in local axes (localForce: 12 values, end i then end j)
            f = ops.eleResponse(mo['ele'], 'localForce') or []
            k = LOCAL_IDX.get(mo.get('comp', 'M3'), 5) + (6 if mo.get('end') == 'j' else 0)
            v = f[k] if len(f) > k else 0.0
            return -v if mo.get('end') != 'j' else v   # end i: sign of the internal force (OpenSees gives the force on the element)
        if ty == 'strain':  # fiber at (y, z) of the end section: [stress, strain]
            sec = 1 if mo.get('end') != 'j' else int(mo.get('np', 5))
            r = ops.eleResponse(mo['ele'], 'section', sec, 'fiber', float(mo.get('y', 0.0)), float(mo.get('z', 0.0)), 'stressStrain') or []
            return r[1] if mo.get('dof') != 'stress' and len(r) > 1 else (r[0] if r else 0.0)
    except Exception:
        return 0.0
    return 0.0


def control_node():
    tops = [s for s in STORIES if s.get('master')]
    if tops:
        top = max(tops, key=lambda s: s['z'])
        return top['master'], top['z']
    zmax = max(r[3] for r in m['nodes'])
    cands = [r[0] for r in m['nodes'] if abs(r[3] - zmax) < 1e-6 and r[0] < 100000]
    return cands[0], zmax


def lateral_pattern(kind, d):
    w = {}
    if kind == 'Modal':
        modes = do_eigen(6)
        best = max(modes, key=lambda md: md['ratio'][d])
        for t, ms in MASSES.items():
            w[t] = ms * best['phi'][t][d]
        s = sum(w.values())
        if s < 0:
            w = {t: -v for t, v in w.items()}
    elif kind == 'Triangular':
        zmin = min(r[3] for r in m['nodes'])
        for t, ms in MASSES.items():
            w[t] = ms * (COORD[t][2] - zmin)
    else:
        for t, ms in MASSES.items():
            w[t] = ms
    tot = sum(w.values()) or 1.0
    return {t: v / tot for t, v in w.items()}


def case_pushover(c):
    build()
    if c.get('prev'):
        run_prev(c['prev'])
    d = DIRIDX.get(c.get('dir', 'X'), 0)
    cn, H = control_node()
    if c.get('ctrlTag'):
        cn = int(c['ctrlTag'])
        H = next((r[3] for r in m['nodes'] if r[0] == cn), H)
    # 'Control node': one unit load at the control node (laboratory specimen: actuator at the top of the column / wall)
    w = {cn: 1.0} if c.get('pattern') == 'Control node' else lateral_pattern(c.get('pattern', 'Modal'), d)
    ts, pt = new_tag(), new_tag()
    ops.timeSeries('Linear', ts)
    ops.pattern('Plain', pt, ts)
    for t, v in w.items():
        F = [0.0] * 6
        F[d] = v
        if abs(v) > 0:
            ops.load(t, *F)
    zmin = min(r[3] for r in m['nodes'])
    tgt = float(c.get('target', 0.02))
    target = tgt * (H - zmin) if tgt < 0.2 else tgt
    n = max(1, int(c.get('steps', 200)))
    du = target / n
    # displacement path: monotonic, or cyclic (0 → +a → −a → 0 for each amplitude, 'cycles' times)
    incs = [du] * n
    if c.get('protocol') == 'cyclic':
        amps = [float(v) for v in str(c.get('amps', '0.25 0.5 0.75 1.0')).replace(',', ' ').split() if v.strip()]
        ncyc = max(1, int(c.get('cycles', 2)))
        path = []
        for a_ in amps:
            for _ in range(ncyc):
                path += [a_ * target, -a_ * target, 0.0]
        total = sum(abs(b_ - a_) for a_, b_ in zip([0.0] + path[:-1], path)) or target
        incs, cur = [], 0.0
        for p_ in path:
            ns = max(2, int(round(n * abs(p_ - cur) / total)))
            incs += [(p_ - cur) / ns] * ns
            cur = p_
        n = len(incs)
        log('  cyclic pushover: amplitudes', amps, 'x', ncyc, 'cycles,', n, 'steps')
    # explicit path from the protocol editor (OS.Lab.path in the GUI): peaks of a standard / table protocol or a test displacement history
    pth = c.get('path')
    if c.get('protocol') not in (None, 'mono', 'cyclic') and pth and pth.get('v'):
        mult = (H - zmin) if pth.get('unit') == 'drift' else (0.001 if pth.get('unit') == 'mm' else 1.0)
        path = [float(v) * mult for v in pth['v']]
        dense = pth.get('dense', False)
        total = sum(abs(b_ - a_) for a_, b_ in zip([0.0] + path[:-1], path)) or 1.0
        target = max(abs(v) for v in path) or target
        incs, cur = [], 0.0
        for p_ in path:
            if abs(p_ - cur) < 1e-12:
                continue
            ns = max(1 if dense else 2, int(round(n * abs(p_ - cur) / total)))
            incs += [(p_ - cur) / ns] * ns
            cur = p_
        n = len(incs)
        du = incs[0] if incs else du
        log('  %s protocol: %d target points, max |u| = %.5g m, %d steps' % (c.get('protocol'), len(path), target, n))
    ops.wipeAnalysis()
    solver_common(max(100, int(SOLV.get('maxIter', 50))))
    ops.integrator('DisplacementControl', cn, d + 1, du)
    ops.analysis('Static')
    curve = {'disp': [0.0], 'shear': [0.0]}
    hist = {s['name']: [0.0] for s in STORIES}
    rec = Rec(n, 'roof displacement (m)')
    ok_all, msg = True, 'ok'
    cur_du = du
    for k in range(n):
        if incs[k] != cur_du:
            cur_du = incs[k]
            ops.integrator('DisplacementControl', cn, d + 1, cur_du)

        u_goal = ops.nodeDisp(cn, d + 1) + cur_du

        def sub():
            def adv(hh):
                ops.integrator('DisplacementControl', cn, d + 1, hh)
                return ops.analyze(1)
            r = adaptive_substeps(lambda: u_goal - ops.nodeDisp(cn, d + 1), adv, (5, 25, 125))
            ops.integrator('DisplacementControl', cn, d + 1, cur_du)
            return r
        if try_step(substep_fn=sub) != 0:
            ok_all, msg = False, 'stopped at step %d/%d (no convergence)' % (k + 1, n)
            break
        ops.reactions()
        V = -sum(ops.nodeReaction(t, d + 1) for t in BASE_NODES)
        curve['disp'].append(rnd(ops.nodeDisp(cn, d + 1)))
        curve['shear'].append(rnd(V))
        for s in STORIES:
            hist[s['name']].append(rnd(story_disp(s, d)))
        rec.step(k, ops.nodeDisp(cn, d + 1))
        checkpoint(c['name'], lambda: pack(False, 'interrupted at step %d/%d (partial results)' % (k + 1, n)))

    def pack(ok_, msg_):
        out = as_env(collect())
        out.update({'ok': ok_, 'msg': msg_, 'curve': curve, 'storyHist': hist, 'controlNode': cn, 'dir': c.get('dir', 'X'), 'protocol': c.get('protocol', 'mono')})
        out.update(rec.out())
        return out
    return pack(ok_all, msg)


def rayleigh_springs_off():
    """Zareian & Medina (2010): no stiffness-proportional damping in zeroLength springs (lumped hinges, releases,
    links) — their very high initial / rigid stiffness would create spurious damping moments."""
    if ZL_TAGS:
        try:
            ops.region(900001, '-ele', *ZL_TAGS, '-rayleigh', 0.0, 0.0, 0.0, 0.0)
            log('  damping: stiffness-proportional part removed from %d zeroLength springs' % len(ZL_TAGS))
        except Exception as ex:
            log('  ! region -rayleigh not applied:', ex)


def set_damping(c):
    """Viscous damping for time history (Analysis › Load case › Damping):
    Rayleigh with the stiffness matrix chosen (committed — default, initial, tangent) anchored at modes i and j or at two
    periods, mass-proportional only, stiffness-proportional only, or modal damping (ops.modalDamping, constant ζ in
    every computed mode; needs OpenSees ≥ 3.4). zeroLength springs never get stiffness-proportional damping."""
    z = float(c.get('damping', 0.05))
    kind = c.get('dampType', 'Rayleigh') or 'Rayleigh'
    K = c.get('dampK', 'committed') or 'committed'
    nm = max(2, int(c.get('dampModeJ', 2) or 2), int(c.get('dampModeI', 1) or 1), int(c.get('dampModes', 0) or 0))
    lam = None
    solvers = ((('-fullGenLapack', nm),) if len(MASSES) < 3 else ()) + ((nm,), ('-genBandArpack', nm), ('-fullGenLapack', nm))
    for args in solvers:   # the default ARPACK solver can fail after a static analysis (info -9999): try the others
        try:
            lam = ops.eigen(*args)
            if lam and all(v > 0 for v in lam):
                break
        except Exception as ex:
            log('  ! eigen', args, ex)
            lam = None
    if not lam:
        raise RuntimeError('eigen analysis for the damping failed')
    w = [math.sqrt(abs(v)) for v in lam]
    if kind == 'Modal':
        nmd = int(c.get('dampModes', 0) or 0) or len(w)
        try:
            ops.modalDamping(z)
            log('  damping: modal zeta = %.3f in %d modes (T1 = %.3f s)' % (z, len(w), 2 * math.pi / w[0]))
            return
        except Exception as ex:
            log('  ! modalDamping not available in this OpenSees (%s) — using Rayleigh' % ex)
            kind = 'Rayleigh'
    if c.get('dampT1') and c.get('dampT2'):
        wi, wj = 2 * math.pi / float(c['dampT1']), 2 * math.pi / float(c['dampT2'])
    elif c.get('dampModeJ'):
        i, j = int(c.get('dampModeI', 1) or 1), int(c.get('dampModeJ', 2) or 2)
        wi = w[min(i, len(w)) - 1]
        wj = w[min(j, len(w)) - 1] if len(w) >= 2 else wi * 3
    else:   # default: T1 and 0.2·T1 (the period range that matters for a yielding building; modes 1 and 2 of a 3D model are often X and Y with almost the same period)
        wi = w[int(c.get('dampModeI', 1) or 1) - 1]
        wj = 5 * wi
    if kind == 'Mass-proportional':
        a0, a1 = 2 * z * wi, 0.0
    elif kind == 'Stiffness-proportional':
        a0, a1 = 0.0, 2 * z / wi
    else:
        a0, a1 = 2 * z * wi * wj / (wi + wj), 2 * z / (wi + wj)
    bK, bInit, bComm = (a1, 0.0, 0.0) if K == 'tangent' else (0.0, a1, 0.0) if K == 'initial' else (0.0, 0.0, a1)
    ops.rayleigh(a0, bK, bInit, bComm)
    log('  damping: %s zeta = %.3f, w = %.3f / %.3f rad/s (T = %.3f / %.3f s), alphaM = %.4g, betaK(%s) = %.4g' % (kind, z, wi, wj if kind == 'Rayleigh' else wi, 2 * math.pi / wi, 2 * math.pi / (wj if kind == 'Rayleigh' else wi), a0, K, a1))
    rayleigh_springs_off()


def case_th(c):
    build()
    if c.get('prev'):
        run_prev(c['prev'])
    d = DIRIDX.get(c.get('dir', 'X'), 0)
    f = FUNCS[c['func']]
    set_damping(c)
    fac = float(c.get('scale', 1.0)) * (G if f.get('units', 'g') == 'g' else 1.0)
    # components: the main record + optional extra directions (bidirectional / vertical excitation)
    comps = [(d, f, fac)]
    extra = list(c.get('comps', []) or [])
    for k_ in ('2', '3'):
        if c.get('func' + k_):
            extra.append({'func': c['func' + k_], 'dir': c.get('dir' + k_, 'Y'), 'scale': c.get('scale' + k_, c.get('scale', 1.0))})
    for cc in extra:
        if cc.get('func') in FUNCS and cc.get('dir') in DIRIDX:
            fc = FUNCS[cc['func']]
            comps.append((DIRIDX[cc['dir']], fc, float(cc.get('scale', 1.0)) * (G if fc.get('units', 'g') == 'g' else 1.0)))
    for dd, ff, fa in comps:
        ts, pt = new_tag(), new_tag()
        ops.timeSeries('Path', ts, '-dt', ff['dt'], '-values', *ff['values'], '-factor', fa)
        ops.pattern('UniformExcitation', pt, dd + 1, '-accel', ts)
    if len(comps) > 1:
        log('  multi-directional excitation:', ', '.join('%s×%.3g' % ('XYZ'[dd], fa / G) for dd, ff, fa in comps))
    ops.wipeAnalysis()
    solver_common()
    set_th_integrator()
    ops.analysis('Transient')
    log('  solver: %s / %s / %s tol %g / %s%s / %s' % (SOLV['constraints'], SOLV['system'], SOLV['test'], float(SOLV['tol']), SOLV['algorithm'],
        ' + fallbacks' if SOLV.get('fallback', True) else '', SOLV['thIntegrator']))
    dt = float(c.get('dt', f['dt']))
    n = int(c.get('steps', len(f['values'])))
    tail = float(c.get('tail', 0) or 0)          # free vibration after the record (for residual drift)
    n_rec = n
    n += int(round(tail / dt)) if tail > 0 else 0
    pfa = {s['name']: 0.0 for s in STORIES}     # peak absolute floor acceleration (g), direction d
    agf = [ff for dd, ff, fa in comps if dd == d]
    agfac = [fa for dd, ff, fa in comps if dd == d]
    cn, H = control_node()
    hist = {'time': [0.0], 'ag': [0.0], 'roof': [0.0], 'base': [0.0]}
    sh = {s['name']: [0.0] for s in STORIES}
    fenv = {e: [0.0] * (6 * NST) for e in FRAME_TAGS}
    denv = {s['name']: 0.0 for s in STORIES}
    ok_all, msg = True, 'ok'
    every = max(1, n // 2000)
    tvec = [i * f['dt'] for i in range(len(f['values']))]
    light = bool(c.get('light'))
    lim = float(c.get('collapseDrift', 0.10))
    collapse = False
    rec = None if light else Rec(n, 'time (s)')
    # peak joint velocities / accelerations (translations, global X Y Z): relative to the ground and absolute
    # (absolute = relative + ground motion in the excitation direction d; ground velocity by trapezoidal integration of ag)
    jpk = {'vel': {}, 'acc': {}, 'velAbs': {}, 'accAbs': {}, 'vg': 0.0, 'agPrev': 0.0}

    def pack(ok_, msg_):
        out_ = _th_pack(c, d, fenv, pfa, tail, n_rec, hist, sh, denv, cn, rec, ok_, msg_)
        if not light:
            out_['jointPeak'] = {k: {str(t): [rnd(v, 5) for v in vv] for t, vv in jpk[k].items()} for k in ('vel', 'acc', 'velAbs', 'accAbs')}
        return out_
    for k in range(n):
        t_goal = ops.getTime() + dt

        def sub():
            ns = max(1, int(SOLV.get('substeps', 4)))
            return adaptive_substeps(lambda: t_goal - ops.getTime(), lambda hh: ops.analyze(1, hh), (ns, ns * 5, ns * 25))
        if try_step(dt=dt, substep_fn=sub) != 0:
            ok_all, msg = False, 'stopped at t=%.3f s (no convergence)' % ops.getTime()
            break
        t = ops.getTime()
        for e in ([] if light else FRAME_TAGS):
            fr = frame_forces(e)
            fe = fenv[e]
            for i in range(6 * NST):
                if abs(fr[i]) > abs(fe[i]):
                    fe[i] = fr[i]
        prev = None
        for s in STORIES:
            u = story_disp(s, d)
            if prev is not None and s['z'] > prev[0]:
                dr = abs(u - prev[1]) / (s['z'] - prev[0])
                denv[s['name']] = max(denv[s['name']], dr)
            prev = (s['z'], u)
        if not light:
            try:
                ag_j = sum(interp_dt(ff['values'], ff['dt'], t) * fa for ff, fa in zip(agf, agfac))
                jpk['vg'] += 0.5 * (jpk['agPrev'] + ag_j) * (t - (t_goal - dt))
                jpk['agPrev'] = ag_j
                for tg in NODE_TAGS:
                    vr, ar = ops.nodeVel(tg)[:3], ops.nodeAccel(tg)[:3]
                    va, aa = list(vr), list(ar)
                    if d < len(va):
                        va[d] += jpk['vg']
                        aa[d] += ag_j
                    for key, vals in (('vel', vr), ('acc', ar), ('velAbs', va), ('accAbs', aa)):
                        pk = jpk[key].get(tg)
                        if pk is None:
                            jpk[key][tg] = [abs(v) for v in vals]
                        else:
                            for i_, v in enumerate(vals):
                                if abs(v) > pk[i_]:
                                    pk[i_] = abs(v)
            except Exception:
                pass
        try:
            ag_t = sum(interp_dt(ff['values'], ff['dt'], t) * fa for ff, fa in zip(agf, agfac))
            for s in STORIES:
                ac = ops.nodeAccel(s['master'] if s.get('master') else s['nodes'][0], d + 1) + ag_t
                pfa[s['name']] = max(pfa[s['name']], abs(ac) / G)
        except Exception:
            pass
        if k % every == 0 or k == n - 1:
            ops.reactions()
            hist['time'].append(rnd(t))
            hist['ag'].append(rnd(interp_dt(f['values'], f['dt'], t) * fac / G))
            hist['roof'].append(rnd(ops.nodeDisp(cn, d + 1)))
            hist['base'].append(rnd(-sum(ops.nodeReaction(tg, d + 1) for tg in BASE_NODES)))
            for s in STORIES:
                sh[s['name']].append(rnd(story_disp(s, d)))
        if rec:
            rec.step(k, t)
            checkpoint(c['name'], lambda: pack(False, 'interrupted at t=%.3f s (partial results)' % ops.getTime()))
        if light and max(denv.values() or [0.0]) > lim:
            collapse = True
            break
    if light:
        return {'ok': ok_all, 'collapse': collapse or not ok_all, 'drift': max(denv.values() or [0.0]), 'driftStory': dict(denv),
                'pfa': max(pfa.values() or [0.0]), 'roof': max(abs(v) for v in hist['roof']) if hist['roof'] else 0.0}
    return pack(ok_all, msg)


def _th_pack(c, d, fenv, pfa, tail, n_rec, hist, sh, denv, cn, rec, ok_all, msg):
    r = collect()
    out = as_env(r)
    out['forcesEnv'] = {e: [rnd(v) for v in fe] for e, fe in fenv.items()}
    resid, prev = {}, None
    for s in STORIES:
        u = story_disp(s, d)
        resid[s['name']] = rnd(abs(u - prev[1]) / (s['z'] - prev[0])) if prev is not None and s['z'] > prev[0] else 0.0
        prev = (s['z'], u)
    out.update({'residualDrift': resid, 'pfa': {k: rnd(v) for k, v in pfa.items()}, 'tail': tail, 'nRecord': n_rec})
    out.update({'ok': ok_all, 'msg': msg, 'hist': hist, 'storyHist': sh, 'driftEnv': {k: rnd(v) for k, v in denv.items()},
                'controlNode': cn, 'dir': c.get('dir', 'X')})
    out.update(rec.out())
    return out


def sa_record(vals, dt, T, zeta=0.05):
    """Pseudo-acceleration of a linear SDOF (Newmark average acceleration), same units as vals."""
    w = 2 * math.pi / T
    k, cc = w * w, 2 * zeta * w
    sub = max(1, int(math.ceil(dt / (T / 20.0))))
    h = dt / sub
    kh = k + 2 * cc / h + 4 / (h * h)
    u = v = umax = 0.0
    a = -vals[0]
    for i in range(1, len(vals)):
        for j in range(1, sub + 1):
            p = -(vals[i - 1] + (vals[i] - vals[i - 1]) * j / sub)
            un = (p + 4 / (h * h) * u + 4 / h * v + a + cc * (2 / h * u + v)) / kh
            vn = 2 / h * (un - u) - v
            a = 4 / (h * h) * (un - u) - 4 / h * v - a
            u, v = un, vn
            umax = max(umax, abs(u))
    return k * umax


def case_ida(c):
    """Incremental dynamic analysis: every record scaled to each IM level (Sa(T1) or PGA, in g).
    The run list can be split over several processes (--part=k/N) and merged by the app."""
    recs = c.get('records') or []
    if isinstance(recs, str):
        recs = [x.strip() for x in recs.split(',')]
    recs = [r for r in recs if r in FUNCS]
    levels = [float(v) for v in str(c.get('levels', '0.1 0.2 0.3 0.5 0.75 1.0 1.25 1.5')).replace(',', ' ').split() if v.strip()]
    if not recs or not levels:
        return {'ok': False, 'msg': 'IDA needs at least 1 record and 1 IM level'}
    build()
    lam = ops.eigen('-fullGenLapack', 1) if len(MASSES) < 3 else ops.eigen(1)
    T1 = float(c.get('T1') or 0) or 2 * math.pi / math.sqrt(lam[0])
    im_kind = c.get('im', 'Sa')
    zeta = float(c.get('damping', 0.05))
    runs = [(r, lv) for r in recs for lv in levels]
    k_part, n_part = PART
    mine = [x for i, x in enumerate(runs) if i % n_part == k_part]
    out = {'T1': rnd(T1), 'im': im_kind, 'levels': levels, 'records': {}}
    for r in recs:
        f = FUNCS[r]
        vals = [v if f.get('units', 'g') == 'g' else v / G for v in f['values']]
        im_rec = sa_record(vals, f['dt'], T1, zeta) if im_kind == 'Sa' else max(abs(v) for v in vals)
        out['records'][r] = {'imRec': rnd(im_rec), 'pts': []}
    log('  IDA: T1 = %.3f s, %d records x %d levels = %d analyses (part %d/%d: %d)' % (T1, len(recs), len(levels), len(runs), k_part + 1, n_part, len(mine)))
    for i, (r, lv) in enumerate(mine):
        rr = out['records'][r]
        sc = lv / max(rr['imRec'], 1e-9)
        c2 = {'func': r, 'dir': c.get('dir', 'X'), 'scale': sc, 'damping': zeta, 'prev': c.get('prev'), 'light': True,
              'dampType': c.get('dampType'), 'dampK': c.get('dampK'), 'dampModeI': c.get('dampModeI'), 'dampModeJ': c.get('dampModeJ'), 'dampT1': c.get('dampT1'), 'dampT2': c.get('dampT2'),
              'collapseDrift': float(c.get('collapseDrift', 0.10)), 'comps': [], 'func2': None, 'func3': None}
        try:
            res = case_th(c2)
        except Exception as e:
            res = {'ok': False, 'collapse': True, 'drift': float('nan'), 'pfa': 0.0, 'roof': 0.0}
            log('  ! IDA', r, lv, e)
        rr['pts'].append([lv, rnd(res['drift']), rnd(res['pfa']), bool(res['collapse']), rnd(sc)])
        log('  IDA %s  IM=%.3f g  scale %.3f  max drift %.4f%s' % (r, lv, sc, res['drift'], '  COLLAPSE' if res['collapse'] else ''))
        progress(i, len(mine))
    for rr in out['records'].values():
        rr['pts'].sort(key=lambda p: p[0])
    return {'ok': True, 'msg': '%d analyses' % len(mine), 'ida': out, 'part': [k_part, n_part], 'type': 'ida'}


def proto(mode, A, n, pos, neg):
    """Same loading protocol as OS.Mat.protocol in the GUI."""
    pts, seg = [0.0], 40

    def add(to):
        fr = pts[-1]
        for k in range(1, seg + 1):
            pts.append(fr + (to - fr) * k / seg)
    if mode == 'mono':
        add(A * (pos if pos >= neg else -neg))
        return pts
    for k in range(1, n + 1):
        add(A * k / n * pos)
        add(-A * k / n * neg)
    add(0.0)
    return pts


def material_tests():
    """Stress-strain of every material under the GUI protocol, computed by OpenSees (testUniaxialMaterial)."""
    out = {}
    ops.wipe()
    ops.model('basic', '-ndm', 3, '-ndf', 6)
    build_materials()
    for t in m.get('matTests', []):
        try:
            ops.testUniaxialMaterial(t['tag'])
            xs, ys = proto(t['mode'], t['A'], t['n'], t['pos'], t['neg']), []
            for e in xs:
                ops.setStrain(e)
                ys.append(ops.getStress() / (1.0 if t['raw'] else 1000.0))
            out[t['name']] = {'x': [rnd(v) for v in xs], 'y': [rnd(v) for v in ys]}
        except Exception as ex:
            log('  ! material test', t['name'], 'failed:', ex)
    return out


def section_tests():
    """Cyclic moment-curvature of every fiber section at constant axial load (zeroLengthSection), by OpenSees."""
    out = {}
    for st in m.get('secTests', []):
        res = {}
        for axis, dof in (('z', 6), ('y', 5)):
            try:
                ops.wipe()
                ops.model('basic', '-ndm', 3, '-ndf', 6)
                build_materials()
                ops.node(1, 0, 0, 0)
                ops.node(2, 0, 0, 0)
                ops.fix(1, 1, 1, 1, 1, 1, 1)
                ops.fix(2, 0, 1, 1, 1, 0 if dof == 5 else 1, 0 if dof == 6 else 1)
                ops.element('zeroLengthSection', 1, 1, 2, st['tag'])
                ops.timeSeries('Constant', 1)
                ops.pattern('Plain', 1, 1)
                ops.load(2, st['P'], 0, 0, 0, 0, 0)
                ops.constraints('Plain'); ops.numberer('Plain'); ops.system('BandGeneral')
                ops.test('NormUnbalance', 1e-8, 50, 0); ops.algorithm('Newton')
                ops.integrator('LoadControl', 0.0); ops.analysis('Static'); ops.analyze(1)
                ops.timeSeries('Linear', 2)
                ops.pattern('Plain', 2, 2)
                F = [0.0] * 6; F[dof - 1] = 1.0
                ops.load(2, *F)
                ops.test('NormDispIncr', 1e-9, 100, 0)
                xs, ys, cur = [0.0], [0.0], 0.0
                for tgt in proto(st['mode'], st['phi'], st['n'], 1, 1)[1:]:
                    ops.integrator('DisplacementControl', 2, dof, tgt - cur)
                    ops.analysis('Static')
                    if ops.analyze(1) != 0:
                        break
                    cur = ops.nodeDisp(2, dof)
                    xs.append(rnd(cur)); ys.append(rnd(ops.getLoadFactor(2)))
                res[axis] = {'x': xs, 'y': ys}
            except Exception as ex:
                log('  ! section test', st['name'], axis, 'failed:', ex)
        out[st['name']] = {'P': st['P'], 'curves': res}
    return out


def fail_diag(k=5):
    """where a failed case went wrong: the joints with the largest unbalanced force (did not reach equilibrium) and the
    largest displacement (a mechanism or a softening zone), read from the state OpenSees stopped in. Tags only; the GUI
    turns them into model objects (U5)."""
    unb, dsp = [], []
    for t in NODE_TAGS:
        try:
            u = ops.nodeUnbalance(t)
            d = ops.nodeDisp(t)
        except Exception:
            continue
        fu = math.sqrt(sum(v * v for v in u[:3])) if u else 0.0
        mu = math.sqrt(sum(v * v for v in u[3:6])) if u and len(u) > 3 else 0.0
        du = math.sqrt(sum(v * v for v in d[:3])) if d else 0.0
        if fu != fu or du != du:  # NaN: the solution blew up at this joint
            fu, du = float('inf'), float('inf')
        unb.append((max(fu, mu), t))
        dsp.append((du, t))
    unb.sort(reverse=True)
    dsp.sort(reverse=True)
    big = lambda v: 1e30 if v == float('inf') else rnd(v)
    return {'unbalance': [[t, big(v)] for v, t in unb[:k] if v > 1e-6],
            'disp': [[t, big(v)] for v, t in dsp[:k] if v > 0]}


def case_removal(c):
    """Progressive collapse, alternate path (GSA 2016 / UFC 4-023-03 nonlinear dynamic procedure): gravity G = loads of the case
    (default 1.2D + 0.5L) applied statically on the intact structure, then the chosen columns are removed and their end forces
    on the remaining structure are ramped to zero over tr (sudden removal), followed by free vibration for the given duration.
    Free joints left without any element (inner joints of a meshed column) are fixed so they do not make the matrix singular."""
    build()
    fids = [x.strip() for x in str(c.get('removeCols', '')).replace(';', ',').split(',') if x.strip()]
    rem = [f['tag'] for f in m['frames'] if f.get('fid') in fids]
    if not rem:
        return {'ok': False, 'msg': 'no column to remove (give the column object ids)', 'caseType': 'ColumnRemoval'}
    ok, msg = run_static_loads(c.get('loads', []), int(c.get('gsteps', 10) or 10), skip=set(rem))
    if not ok:
        return {'ok': False, 'msg': 'gravity before removal: ' + msg, 'caseType': 'ColumnRemoval'}
    ops.loadConst('-time', 0.0)
    set_damping(c)
    # end forces of the removed elements on the joints that stay (element resisting forces, global axes)
    rem_set = set(rem)
    keep_nodes = set()
    for e in m['elements']:
        if e['tag'] not in rem_set:
            keep_nodes.update(e['nodes'])
    P = {}
    for e in m['elements']:
        if e['tag'] not in rem_set:
            continue
        try:
            gf = list(ops.eleResponse(e['tag'], 'globalForce'))
        except Exception:
            gf = []
        for k, nd in enumerate(e['nodes'][:2]):
            if nd in keep_nodes and len(gf) >= 12:
                acc = P.setdefault(nd, [0.0] * 6)
                for q in range(6):   # P_ext = Σ element resisting forces → the removed element's share is replaced by −R_e
                    acc[q] -= gf[6 * k + q]
    top = None
    for f in m['frames']:
        if f['tag'] in rem_set:
            for nd in (f['i'], f['j']):
                if nd in keep_nodes and (top is None or NODE_XYZ[nd][2] > NODE_XYZ[top][2]):
                    top = nd
    ops.wipeAnalysis()   # the static analysis objects keep pointers to the element: clear them before removal
    for t in rem:
        ops.remove('element', t)
    orphan = set()
    for e in m['elements']:
        if e['tag'] in rem_set:
            orphan.update(n for n in e['nodes'] if n not in keep_nodes)
    fixed = set(f[0] for f in m['fix'])
    for nd in orphan:
        if nd not in fixed:
            try:
                ops.fix(nd, 1, 1, 1, 1, 1, 1)
            except Exception:
                pass
    tr = max(1e-4, float(c.get('tr', 0.02) or 0.02))
    dur = float(c.get('duration', 2.0) or 2.0)
    dt = float(c.get('dt', 0.005) or 0.005)
    ts, pt = new_tag(), new_tag()
    ops.timeSeries('Path', ts, '-time', 0.0, tr, 1e6, '-values', 1.0, 0.0, 0.0)
    ops.pattern('Plain', pt, ts)
    for nd, F in P.items():
        ops.load(nd, *F)
    log('  removed %d element(s) of %s; replacement forces at %d joint(s) ramped to 0 in %.3f s; %d free inner joint(s) fixed'
        % (len(rem), ', '.join(fids), len(P), tr, len([n for n in orphan if n not in fixed])))
    ops.wipeAnalysis()
    solver_common()
    set_th_integrator()
    ops.analysis('Transient')
    n = max(1, int(round(dur / dt)))
    rec = Rec(n, 'time (s)')
    hist = {'t': [0.0], 'uz': [0.0]}
    uz0 = ops.nodeDisp(top, 3) if top else 0.0
    ok_all, msg = True, 'ok'
    for k in range(n):
        t_goal = ops.getTime() + dt

        def sub():
            ns = max(1, int(SOLV.get('substeps', 4)))
            return adaptive_substeps(lambda: t_goal - ops.getTime(), lambda hh: ops.analyze(1, hh), (ns, ns * 5, ns * 25))
        if try_step(dt=dt, substep_fn=sub) != 0:
            ok_all, msg = False, 'stopped at t=%.3f s (no convergence — collapse likely)' % ops.getTime()
            break
        t = ops.getTime()
        rec.step(k, t)
        if top:
            hist['t'].append(rnd(t))
            hist['uz'].append(rnd(ops.nodeDisp(top, 3) - uz0, 6))
    r = collect()
    out = as_env(r)
    out.update(rec.out())
    uz = hist['uz']
    vel = (uz[-1] - uz[-2]) / (hist['t'][-1] - hist['t'][-2]) if len(uz) > 2 and hist['t'][-1] > hist['t'][-2] else 0.0
    out.update({'ok': ok_all, 'msg': msg, 'caseType': 'ColumnRemoval',
                'removal': {'cols': fids, 'node': top, 'tr': tr, 'hist': hist, 'uzMax': rnd(min(uz), 6), 'uzEnd': rnd(uz[-1], 6), 'vEnd': rnd(vel, 6),
                            'loads': c.get('loads', [])}})
    return out


RUNNERS = {'IDA': case_ida, 'LinearStatic': case_static, 'NonlinearStatic': case_static, 'Modal': case_modal,
           'ResponseSpectrum': case_rs, 'Pushover': case_pushover, 'TimeHistory': case_th, 'ColumnRemoval': case_removal}


# ------------------------------------------------------------------ combinations
def combine(results, combo):
    keys = ('disp', 'reac', 'forces', 'links', 'shell', 'cuts')
    out = {'type': 'env', 'ok': True, 'msg': combo['type']}
    usable = [(it['c'], float(it.get('sf', 1))) for it in combo['items'] if it['c'] in results and 'disp' in results[it['c']]]
    if not usable:
        return {'ok': False, 'msg': 'no linear/static/RS case to combine'}
    skipped = [it['c'] for it in combo['items'] if not (it['c'] in results and 'disp' in results[it['c']])]
    if skipped:
        out['msg'] += ' (skipped: %s)' % ', '.join(skipped)

    def comb_arr(get):
        mx = mn = None
        for name, sf in usable:
            a, b = get(results[name], 'max'), get(results[name], 'min')
            if a is None:
                continue
            if b is None:
                b = a
            hi = [sf * x if sf >= 0 else sf * y for x, y in zip(a, b)]
            lo = [sf * y if sf >= 0 else sf * x for x, y in zip(a, b)]
            if combo['type'] == 'Envelope':
                mx = hi if mx is None else [max(p, q) for p, q in zip(mx, hi)]
                mn = lo if mn is None else [min(p, q) for p, q in zip(mn, lo)]
            else:
                mx = hi if mx is None else [p + q for p, q in zip(mx, hi)]
                mn = lo if mn is None else [p + q for p, q in zip(mn, lo)]
        return [rnd(v) for v in (mx or [])], [rnd(v) for v in (mn or [])]

    for key in keys:
        if key not in results[usable[0][0]]:
            continue
        ref = results[usable[0][0]][key]['max']
        mxd, mnd = {}, {}
        for k in ref:
            a, b = comb_arr(lambda r, w: r[key].get(w, {}).get(k))
            mxd[k], mnd[k] = a, b
        out[key] = {'max': mxd, 'min': mnd}
    a, b = comb_arr(lambda r, w: r['base'].get(w))
    out['base'] = {'max': a, 'min': b}
    return out


# ------------------------------------------------------------------ main
def finite(o):
    """copy of o with every non-finite float replaced by None (strict JSON)"""
    if isinstance(o, float):
        return o if math.isfinite(o) else None
    if isinstance(o, dict):
        return {k: finite(v) for k, v in o.items()}
    if isinstance(o, (list, tuple)):
        return [finite(v) for v in o]
    return o


def write_results(results, combos, tests, t0, final):
    try:
        ver = ops.version()
    except Exception:
        ver = '?'
    res = {'format': 'opensees-studio-results', 'version': 1, 'complete': bool(final),
           'meta': {'name': m['name'], 'date': time.strftime('%Y-%m-%d %H:%M:%S'), 'runtime': round(time.time() - t0, 2), 'opensees': str(ver),
                    'modelHash': m.get('hash', '')},
           'model': {'nodes': m['nodes'], 'frames': [{k: f[k] for k in ('tag', 'i', 'j', 'fid', 'sec', 'kind', 'L', 'axes')} for f in m['frames']],
                     'shells': [{'tag': s['tag'], 'nodes': s['nodes'], 'kind': s['kind'], 'aid': s.get('aid')} for s in m['shells']],
                     'links': m['links'], 'stories': STORIES, 'baseNodes': BASE_NODES, 'secPost': SECPOST,
                     'shellInfo': {s['tag']: {k: s.get(k) for k in ('t', 'E', 'nu', 'ft', 'fc', 'Le', 'layered', 'fy', 'Es')} for s in m['shells'] if s.get('tag')},
                     'hinges': [{k: hg.get(k) for k in ('ele', 'end', 'kind', 'ac')} for hg in HINGES],
                     'infills': INFILLS, 'mvlem': MVLEM, 'shearSprings': SHSPR, 'jointSprings': JTSPR, 'brbs': BRBS, 'ebfLinks': EBFL, 'winkler': m.get('winkler', []),
                     'fiberNp': FIBER, 'monitors': MON,
                     'order': {'nodes': NODE_TAGS, 'shells': SHELL_TAGS, 'fibers': FIBER_TAGS, 'frames': FRAME_TAGS}},
           'nst': NST, 'cases': results, 'combos': combos, 'log': LOG, 'tests': tests,
           'building': {'W': rnd(W_TOTAL), 'H': rnd(H_TOTAL), 'strainSource': STRAIN_SRC['src']}}
    tmp = OUT + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as fh:
        # strict JSON: NaN / Infinity (e.g. a diverged step, a residual norm of inf) would make the whole file unreadable
        # for the GUI (JavaScript JSON.parse rejects them) — they are written as null
        json.dump(finite(res), fh, separators=(',', ':'), allow_nan=False)
    os.replace(tmp, OUT)
    if final:
        with open(OUT + '.complete', 'w') as fh:
            fh.write('ok')


def main():
    want = None
    for a in sys.argv[1:]:
        if a.startswith('--cases'):
            want = set(a.split('=', 1)[1].split(',')) if '=' in a else None
    if '--build-only' in sys.argv:   # model definition only (no analysis, OpenSees not needed)
        TRACE['on'] = True
        TRACE['marks'].append({'case': 'model definition', 'at': 0})
        build()
        TRACE['on'] = False
        write_commands(CMD_OUT)
        if '--eigen-check' in sys.argv and isinstance(ops, _CmdTracer) and ops._real is not None:   # Check Model › mechanisms
            n = max(1, min(3, len(MASSES) - 1))
            T = None
            # full solver only for small models (it took ~1 min for 1600 nodes); an eigen failure of the others = likely mechanism
            for args in ((n,), ('-genBandArpack', n)) + ((('-fullGenLapack', n),) if len(m['nodes']) < 600 else ()):
                try:
                    lam = list(ops.eigen(*args) or [])
                    if len(lam) < n:
                        continue
                    T = [(2 * math.pi / math.sqrt(x)) if x > 0 else float('inf') for x in lam]
                    break
                except Exception as ex:
                    log('  ! eigen', args, ex)
            print('@@EIG ' + json.dumps(None if T is None else [t if math.isfinite(t) else 1e9 for t in T]), flush=True)
        return
    log('OpenSees Studio runner — model', m['name'])
    log('  nodes %d, elements %d (frame %d, shell %d, link %d), total mass %.2f t' % (
        len(m['nodes']), len(m['elements']), len(FRAME_TAGS), len(SHELL_TAGS), len(LINK_TAGS), sum(MASSES.values())))
    for w in m.get('warnings', []):
        log('  ! ' + w)
    results, info = {}, {}
    t0 = time.time()
    tests = {}
    if '--no-tests' not in sys.argv and not CMD_OUT:
        log('> Verifying materials & sections (testUniaxialMaterial / zeroLengthSection) ...')
        PROG['case'] = 'material test & penampang'
        progress(stage='tests')
        try:
            tests = {'materials': material_tests(), 'sections': section_tests()}
        except Exception as ex:
            log('  ! material/section tests skipped:', ex)
    # --cases names the cases explicitly (also cases switched off in the model); otherwise the cases marked to run
    todo = [c for c in m['cases'] if RUNNERS.get(c['type']) and ((c['name'] in want) if want else c.get('run') not in (False, 'tidak'))]
    PROG['nc'] = max(1, len(todo))
    def ck(name, partial):
        pc = dict(results)
        partial['caseType'] = next((c_['type'] for c_ in todo if c_['name'] == name), '')
        partial['defHash'] = next((c_.get('hash', '') for c_ in todo if c_['name'] == name), '')
        pc[name] = partial
        write_results(pc, {}, tests, t0, False)
    CKPT['fn'], CKPT['t'] = ck, time.time()
    for ci, c in enumerate(todo):
        fn = RUNNERS.get(c['type'])
        PROG['case'], PROG['ci'] = c['name'], ci
        progress(stage='start')
        t1 = time.time()
        log('> Case %s (%s) ...' % (c['name'], c['type']))
        TRACE['marks'].append({'case': c['name'], 'at': len(TRACE['cmds'])})
        TRACE['on'] = bool(CMD_OUT)
        try:
            r = fn(c)
        except Exception as e:
            import traceback
            traceback.print_exc()
            r = {'ok': False, 'msg': 'error: %s' % e}
        if not r.get('ok'):
            try:
                r['diag'] = fail_diag()
            except Exception as e:
                log('  ! failure diagnosis not available:', e)
        r['caseType'] = c['type']
        r['defHash'] = c.get('hash', '')
        r['time'] = round(time.time() - t1, 2)
        results[c['name']] = r
        if ci < len(todo) - 1:
            write_results(results, {}, tests, t0, False)   # completed cases are on disk even if the run is stopped later
        log('  %s  %s  (%.1f s)' % ('OK ' if r.get('ok') else 'FAILED', r.get('msg', ''), r['time']))
        PROG['ci'] = ci + 1
        progress(stage='done' if r.get('ok') else 'failed')
    combos = {}
    for cb in m.get('combos', []):
        pool = dict(results)
        pool.update(combos)
        try:
            combos[cb['name']] = combine(pool, cb)
        except Exception as e:
            combos[cb['name']] = {'ok': False, 'msg': 'error: %s' % e}
        log('> Combo %s: %s' % (cb['name'], combos[cb['name']].get('msg')))
    TRACE['on'] = False
    write_results(results, combos, tests, t0, True)
    log('Results saved to', OUT)
    if CMD_OUT:
        write_commands(CMD_OUT)
    PROG['case'], PROG['ci'] = 'finished', PROG['nc']
    progress(stage='finished')


if __name__ == '__main__':
    main()
    # results are on disk: leave at once with exit code 0. Destroying the OpenSees domain at interpreter shutdown can
    # crash on Windows (non-zero exit code), which made the GUI treat a finished case as failed and drop its results.
    try:
        sys.stdout.flush()
        sys.stderr.flush()
    except Exception:
        pass
    os._exit(0)
