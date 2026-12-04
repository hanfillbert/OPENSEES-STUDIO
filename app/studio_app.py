"""OpenSees Studio — desktop app.

Serves the GUI (index.html) on http://127.0.0.1:<port> and runs OpenSeesPy analyses locally with live progress.
  python studio_app.py            -> opens the app window (pywebview if installed, otherwise the default browser)
  python studio_app.py --no-gui   -> server only
Built into a single .exe with build_exe.bat (PyInstaller). The same executable runs the analysis scripts
(--run-script) so OpenSeesPy only has to be bundled once.
"""
import json
import os
import re
import runpy
import subprocess
import sys
import threading
import time
import uuid
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

APP_VERSION = '1.8'
FROZEN = getattr(sys, 'frozen', False)
HERE = getattr(sys, '_MEIPASS', os.path.dirname(os.path.abspath(__file__)))
HOME = os.path.join(os.path.expanduser('~'), 'OpenSeesStudio')
RUNS, MODELS = os.path.join(HOME, 'runs'), os.path.join(HOME, 'models')
JOBS = {}


def list_runs(limit=40):
    groups = {}
    if not os.path.isdir(RUNS):
        return []
    for d in sorted(os.listdir(RUNS), reverse=True)[:400]:
        p = os.path.join(RUNS, d)
        if not os.path.isdir(p):
            continue
        st = {}
        try:
            with open(os.path.join(p, 'status.json'), encoding='utf-8') as fh:
                st = json.load(fh)
        except Exception:
            pass
        res = [f for f in os.listdir(p) if f.endswith('_results.json') or f == 'merged_results.json']
        g = st.get('group') or d[:15]
        e = groups.setdefault(g, {'group': g, 'name': st.get('name') or d[16:], 'time': st.get('time') or os.path.getmtime(p), 'jobs': []})
        nm = st.get('name') or d[16:]
        if len(nm) < len(e['name']):
            e['name'] = nm
        stt = st.get('state', 'done' if res else 'unknown')
        if stt == 'running' and not any(j.dir == p and j.state == 'running' for j in JOBS.values()):
            stt = 'incomplete' if res else 'stopped'   # the app was closed / the PC was switched off during the run
        e['jobs'].append({'dir': d, 'state': stt, 'rc': st.get('rc'),
                          'files': [{'name': f, 'size': os.path.getsize(os.path.join(p, f))} for f in res], 'log_tail': st.get('log_tail', [])[-20:]})
    return sorted(groups.values(), key=lambda e: -e['time'])[:limit]


def _finite(o):
    if isinstance(o, float):
        return o if o == o and abs(o) != float('inf') else None
    if isinstance(o, dict):
        return {k: _finite(v) for k, v in o.items()}
    if isinstance(o, list):
        return [_finite(v) for v in o]
    return o


def merged_results(group):
    """all *_results.json of the processes of one run, merged into one results object (cases of every process)"""
    runs = [r for r in list_runs(400) if r['group'] == group]
    if not runs:
        raise RuntimeError('run not found')
    base, notes = None, []
    files = [(jb, f) for jb in runs[0]['jobs'] for f in jb['files']]
    # the per-process files first; a merged file (it may hold cases kept from an earlier run that was resumed) last
    files = [x for x in files if x[1]['name'] != 'merged_results.json'] + [x for x in files if x[1]['name'] == 'merged_results.json']
    for jb, f in files:
        if True:
            with open(os.path.join(RUNS, jb['dir'], f['name']), encoding='utf-8') as fh:
                txt = fh.read()
            r = json.loads(txt)  # Python also reads NaN / Infinity; finite() below turns them into null
            if f['name'] == 'merged_results.json' and base is not None:
                for k, v in r.get('cases', {}).items():
                    base['cases'].setdefault(k, v)
                notes.append('%s (merged): %s' % (jb['dir'], ', '.join(r.get('cases', {}).keys())))
                continue
            if base is None or (len(r.get('cases', {})) > 0 and 'tests' in r and r.get('tests') and not base.get('tests')):
                if base is not None:
                    r['cases'] = dict(base['cases'], **r['cases'])
                base = r
            else:
                for k, v in r.get('cases', {}).items():
                    if k not in base['cases'] or (v.get('ok') and not base['cases'][k].get('ok')):
                        base['cases'][k] = v
            notes.append('%s: %s' % (jb['dir'], ', '.join(r.get('cases', {}).keys())))
    if base is None:
        raise RuntimeError('no results files in this run')
    base['log'] = (base.get('log') or []) + ['==== merged from ====', *notes]
    return json.dumps(_finite(base), allow_nan=False, separators=(',', ':')).encode('utf-8')


def run_summary(group):
    """per case of a run: ok / partial / failed, message and fingerprint — without sending the (large) results to the GUI"""
    runs = [r for r in list_runs(400) if r['group'] == group]
    if not runs:
        raise RuntimeError('run not found')
    out, mh = {}, ''
    files = [(jb, f) for jb in runs[0]['jobs'] for f in jb['files']]
    files = [x for x in files if x[1]['name'] != 'merged_results.json'] + [x for x in files if x[1]['name'] == 'merged_results.json']
    for jb, f in files:
        if True:
            with open(os.path.join(RUNS, jb['dir'], f['name']), encoding='utf-8') as fh:
                r = json.load(fh)
            mh = mh or (r.get('meta') or {}).get('modelHash', '')
            for k, v in (r.get('cases') or {}).items():
                cur = out.get(k)
                e = {'ok': bool(v.get('ok')), 'partial': bool(v.get('partial')), 'msg': v.get('msg', ''), 'hash': v.get('defHash', ''), 'type': v.get('caseType', '')}
                if not cur or (e['ok'] and not cur['ok']):
                    out[k] = e
    return {'group': group, 'name': runs[0]['name'], 'time': runs[0]['time'], 'modelHash': mh, 'cases': out, 'jobs': [{'dir': j['dir'], 'state': j['state']} for j in runs[0]['jobs']]}


def ram_gb():
    """Total physical memory in GB (Windows: GlobalMemoryStatusEx; Linux/macOS: sysconf) — used by the 'Auto' parallel setting."""
    try:
        if os.name == 'nt':
            import ctypes

            class MS(ctypes.Structure):
                _fields_ = [('dwLength', ctypes.c_ulong), ('dwMemoryLoad', ctypes.c_ulong), ('ullTotalPhys', ctypes.c_ulonglong), ('ullAvailPhys', ctypes.c_ulonglong),
                            ('ullTotalPageFile', ctypes.c_ulonglong), ('ullAvailPageFile', ctypes.c_ulonglong), ('ullTotalVirtual', ctypes.c_ulonglong),
                            ('ullAvailVirtual', ctypes.c_ulonglong), ('ullAvailExtendedVirtual', ctypes.c_ulonglong)]
            st = MS(); st.dwLength = ctypes.sizeof(MS)
            ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(st))
            return round(st.ullTotalPhys / 2**30, 1)
        return round(os.sysconf('SC_PAGE_SIZE') * os.sysconf('SC_PHYS_PAGES') / 2**30, 1)
    except Exception:
        return None


def opensees_info():
    try:
        import openseespy.opensees as ops  # noqa
        try:
            v = ops.version()
        except Exception:
            v = 'openseespy'
        return {'ok': True, 'version': str(v)}
    except Exception as e:  # not installed
        return {'ok': False, 'error': str(e)}


class Job:
    def __init__(self, name, script, args, threads=None, group=None):
        self.threads = threads
        self.group = group or time.strftime('%Y%m%d-%H%M%S')
        self.name = name or 'model'
        self.id = uuid.uuid4().hex[:10]
        safe = ''.join(ch if ch.isalnum() or ch in '-_' else '_' for ch in (name or 'model'))
        if len(safe) > 60:   # keep the end too: it holds the case name of a parallel process
            safe = safe[:28] + '_' + safe[-31:]
        # one folder per process: the job id makes it unique even when several processes of a run start in the same
        # second with long, similar names (they used to share one folder and overwrite each other's results)
        self.dir = os.path.join(RUNS, time.strftime('%Y%m%d-%H%M%S') + '_' + safe + '_' + self.id[:4])
        os.makedirs(self.dir, exist_ok=True)
        self.py = os.path.join(self.dir, safe + '.py')
        self.out = os.path.join(self.dir, safe + '_results.json')
        with open(self.py, 'w', encoding='utf-8') as fh:
            fh.write(script)
        cmd = [sys.executable, '--run-script', self.py] if FROZEN else [sys.executable, '-u', self.py]
        cmd += ['--out=' + self.out] + list(args or [])
        self.state, self.prog, self.log, self.t0, self.rc = 'running', {}, [], time.time(), None
        self.series, self.sbase = [], 0
        env = dict(os.environ, PYTHONUNBUFFERED='1', PYTHONIOENCODING='utf-8')
        if self.threads:  # math-library threads per analysis process (OpenSees itself solves one analysis on one core)
            n = str(max(1, int(self.threads)))
            env.update(OMP_NUM_THREADS=n, OPENBLAS_NUM_THREADS=n, MKL_NUM_THREADS=n)
        flags = 0x08000000 if os.name == 'nt' else 0  # CREATE_NO_WINDOW
        self.p = subprocess.Popen(cmd, cwd=self.dir, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, env=env,
                                  text=True, encoding='utf-8', errors='replace', bufsize=1, creationflags=flags)
        threading.Thread(target=self.pump, daemon=True).start()

    def pump(self):
        for line in self.p.stdout:
            line = line.rstrip('\n')
            if line.startswith('@@P '):
                try:
                    self.prog = json.loads(line[4:])
                except ValueError:
                    pass
            elif line.startswith('@@S '):  # live chart samples
                try:
                    self.series.append(json.loads(line[4:]))
                except ValueError:
                    pass
                if len(self.series) > 60000:
                    del self.series[:20000]
                    self.sbase += 20000
            else:
                self.log.append(line)
                if len(self.log) > 4000:
                    del self.log[:1000]
        self.rc = self.p.wait()
        if self.state == 'running':
            # finished = the results file exists (the exit code alone is not reliable: OpenSees can crash while the
            # process shuts down after the results were written)
            has = os.path.exists(self.out) and os.path.getsize(self.out) > 0
            # complete = the runner wrote its final file (marker); incomplete = it stopped after saving some cases
            self.state = 'done' if has and os.path.exists(self.out + '.complete') else 'incomplete' if has else 'failed'
            if self.state == 'done' and self.rc not in (0, None):
                self.log.append('  (process exit code %s after the results were saved - results kept)' % self.rc)
        self.write_status()

    def write_status(self):
        """status.json in the run folder: lets 'Open Run Results' find and merge the processes of one run later"""
        try:
            with open(os.path.join(self.dir, 'status.json'), 'w', encoding='utf-8') as fh:
                json.dump({'group': self.group, 'name': self.name, 'state': self.state, 'rc': self.rc, 'out': os.path.basename(self.out),
                           'size': os.path.getsize(self.out) if os.path.exists(self.out) else 0, 'time': time.time(), 'log_tail': self.log[-60:]}, fh)
        except Exception:
            pass

    def status(self, since=0, ssince=0):
        i = max(0, ssince - self.sbase)
        return {'id': self.id, 'state': self.state, 'progress': self.prog, 'elapsed': round(time.time() - self.t0, 1),
                'log': self.log[since:], 'nlog': len(self.log), 'rc': self.rc, 'dir': self.dir,
                'series': self.series[i:i + 5000], 'nseries': self.sbase + min(len(self.series), i + 5000)}

    def cancel(self):
        if self.p.poll() is None:
            self.p.kill()
        self.state = 'cancelled'
        self.write_status()


class H(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def send(self, code, body, ctype='application/json'):
        data = body if isinstance(body, bytes) else (json.dumps(body) if ctype == 'application/json' else body).encode('utf-8')
        self.send_response(code)
        self.send_header('Content-Type', ctype + ('; charset=utf-8' if not ctype.startswith('application/octet') else ''))
        self.send_header('Content-Length', str(len(data)))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        self.wfile.write(data)

    def body(self):
        n = int(self.headers.get('Content-Length') or 0)
        return json.loads(self.rfile.read(n).decode('utf-8') or '{}')

    def do_GET(self):
        u = urlparse(self.path)
        q = {k: v[0] for k, v in parse_qs(u.query).items()}
        if u.path in ('/', '/index.html'):
            with open(os.path.join(HERE, 'index.html'), 'rb') as fh:
                return self.send(200, fh.read(), 'text/html')
        if u.path == '/api/ping':
            return self.send(200, {'app': 'opensees-studio', 'version': APP_VERSION, 'opensees': opensees_info(), 'home': HOME, 'cpu': os.cpu_count(), 'ram': ram_gb()})
        if u.path == '/api/status':
            j = JOBS.get(q.get('id'))
            return self.send(200, j.status(int(q.get('since', 0)), int(q.get('ssince', 0)))) if j else self.send(404, {'error': 'no such job'})
        if u.path == '/api/result':
            j = JOBS.get(q.get('id'))
            if not j or not os.path.exists(j.out):
                return self.send(404, {'error': 'no results yet'})
            with open(j.out, 'rb') as fh:
                return self.send(200, fh.read(), 'application/json')
        if u.path == '/api/runs':  # recent runs, grouped (all processes of one run), newest first
            return self.send(200, {'runs': list_runs()})
        if u.path == '/api/run-results':  # merged results of one run group (all its processes)
            try:
                data = merged_results(q.get('group', ''))
            except Exception as e:
                return self.send(404, {'error': str(e)})
            return self.send(200, data, 'application/json')
        if u.path == '/api/run-summary':
            try:
                return self.send(200, run_summary(q.get('group', '')))
            except Exception as e:
                return self.send(404, {'error': str(e)})
        if u.path == '/api/models':
            os.makedirs(MODELS, exist_ok=True)
            fs = sorted((f for f in os.listdir(MODELS) if f.endswith('.json')), key=lambda f: -os.path.getmtime(os.path.join(MODELS, f)))
            return self.send(200, {'dir': MODELS, 'files': [{'name': f, 'mtime': os.path.getmtime(os.path.join(MODELS, f))} for f in fs]})
        if u.path == '/api/examples':  # E3: example files shipped in contoh/
            d = os.path.join(HERE, 'contoh')
            fs = sorted(f for f in os.listdir(d) if f.endswith(('.json', '.e2k', '.s2k', '.txt'))) if os.path.isdir(d) else []
            return self.send(200, {'files': fs})
        if u.path == '/api/example':
            d = os.path.realpath(os.path.join(HERE, 'contoh'))
            f = os.path.realpath(os.path.join(d, os.path.basename(q.get('name', ''))))
            if not f.startswith(d + os.sep) or not os.path.exists(f):
                return self.send(404, {'error': 'not found'})
            with open(f, 'rb') as fh:
                return self.send(200, fh.read(), 'text/plain; charset=utf-8')
        if u.path == '/api/versions':  # model version history (E1): newest first
            hist, out = os.path.join(MODELS, 'history'), []
            if os.path.isdir(hist):
                for d in os.listdir(hist):
                    dd = os.path.join(hist, d)
                    if not os.path.isdir(dd):
                        continue
                    for f in os.listdir(dd):
                        if f.endswith('.json'):
                            fp = os.path.join(dd, f)
                            out.append({'model': d, 'path': d + '/' + f, 'mtime': os.path.getmtime(fp), 'size': os.path.getsize(fp), 'reason': f.rsplit('_', 1)[-1][:-5] if '_' in f else ''})
            out.sort(key=lambda x: -x['mtime'])
            return self.send(200, {'dir': hist, 'files': out[:200]})
        if u.path == '/api/version':
            hist = os.path.realpath(os.path.join(MODELS, 'history'))
            f = os.path.realpath(os.path.join(hist, q.get('path', '')))
            if not f.startswith(hist + os.sep) or not os.path.exists(f):
                return self.send(404, {'error': 'not found'})
            with open(f, 'rb') as fh:
                return self.send(200, fh.read(), 'application/json')
        if u.path == '/api/model':
            f = os.path.join(MODELS, os.path.basename(q.get('name', '')))
            if not os.path.exists(f):
                return self.send(404, {'error': 'not found'})
            with open(f, 'rb') as fh:
                return self.send(200, fh.read(), 'application/json')
        self.send(404, {'error': 'not found'})

    def do_POST(self):
        u = urlparse(self.path)
        q = {k: v[0] for k, v in parse_qs(u.query).items()}
        try:
            b = self.body()
        except ValueError:
            return self.send(400, {'error': 'invalid JSON'})
        if u.path == '/api/run':
            j = Job(b.get('name'), b.get('script', ''), b.get('args', []), b.get('threads'), b.get('group'))
            j.write_status()
            JOBS[j.id] = j
            return self.send(200, {'id': j.id, 'dir': j.dir})
        if u.path == '/api/commands':   # OpenSees commands of the model definition (runner --build-only), for the Command Inspector
            import tempfile
            d = tempfile.mkdtemp(prefix='oss_cmd_', dir=RUNS if os.path.isdir(RUNS) else None)
            py, out = os.path.join(d, 'model.py'), os.path.join(d, 'model_commands')
            with open(py, 'w', encoding='utf-8') as fh:
                fh.write(b.get('script', ''))
            cmd = ([sys.executable, '--run-script', py] if FROZEN else [sys.executable, '-u', py]) + ['--build-only', '--commands=' + out] + (['--eigen-check'] if b.get('eigen') else [])
            flags = 0x08000000 if os.name == 'nt' else 0
            p = subprocess.run(cmd, cwd=d, capture_output=True, text=True, encoding='utf-8', errors='replace', timeout=300, creationflags=flags)
            res = {'ok': os.path.exists(out + '.json'), 'log': (p.stdout + p.stderr)[-4000:], 'dir': d}
            for line in p.stdout.splitlines():
                if line.startswith('@@EIG '):
                    try:
                        res['eigen'] = json.loads(line[6:])
                    except ValueError:
                        pass
            if res['ok']:
                with open(out + '.json', encoding='utf-8') as fh:
                    res['data'] = json.load(fh)
                for ext in ('py', 'tcl'):
                    with open(out + '.' + ext, encoding='utf-8') as fh:
                        res[ext] = fh.read()
            return self.send(200, res)
        if u.path == '/api/cancel':
            j = JOBS.get(q.get('id') or b.get('id'))
            if j:
                j.cancel()
            return self.send(200, {'ok': bool(j)})
        if u.path == '/api/save-result':  # merged results of a parallel run, written into the main run folder
            j = JOBS.get(b.get('id'))
            if not j:
                return self.send(404, {'error': 'job not found'})
            path = os.path.join(j.dir, 'merged_results.json')
            with open(path, 'w', encoding='utf-8') as fh:
                fh.write(b.get('content', ''))
            return self.send(200, {'ok': True, 'path': path})
        if u.path == '/api/save':
            os.makedirs(MODELS, exist_ok=True)
            name = os.path.basename(b.get('name') or 'model.json')
            if not name.endswith('.json'):
                name += '.json'
            with open(os.path.join(MODELS, name), 'w', encoding='utf-8') as fh:
                fh.write(b.get('content', ''))
            return self.send(200, {'ok': True, 'path': os.path.join(MODELS, name)})
        if u.path == '/api/autosave':  # E1: one version file per capture, the oldest beyond `keep` removed
            safe = re.sub(r'[^\w\-]+', '_', b.get('name') or 'model')[:60] or 'model'
            d = os.path.join(MODELS, 'history', safe)
            os.makedirs(d, exist_ok=True)
            reason = re.sub(r'[^a-z]+', '', (b.get('reason') or 'auto').lower())[:12] or 'auto'
            fn = os.path.join(d, time.strftime('%Y%m%d-%H%M%S') + '_' + reason + '.json')
            with open(fn, 'w', encoding='utf-8') as fh:
                fh.write(b.get('content', ''))
            fs = sorted((os.path.join(d, f) for f in os.listdir(d) if f.endswith('.json')), key=os.path.getmtime)
            for old in fs[:max(0, len(fs) - int(b.get('keep') or 40))]:
                try:
                    os.remove(old)
                except OSError:
                    pass
            return self.send(200, {'ok': True, 'path': fn})
        if u.path == '/api/open-folder':
            p = b.get('path') or HOME
            try:
                if os.name == 'nt':
                    os.startfile(p)  # noqa
                else:
                    subprocess.Popen(['open' if sys.platform == 'darwin' else 'xdg-open', p])
            except Exception as e:
                return self.send(200, {'ok': False, 'error': str(e)})
            return self.send(200, {'ok': True})
        self.send(404, {'error': 'not found'})


def run_script(path, extra):
    """Analysis subprocess inside the frozen exe: run a generated OpenSeesPy script."""
    # A --windowed exe may start with no usable stdout/stderr: re-attach them to the pipe the GUI passed in.
    for name, fd in (('stdout', 1), ('stderr', 2)):
        st = getattr(sys, name)
        try:
            if st is None or st.fileno() < 0:
                raise OSError
            st.reconfigure(encoding='utf-8', errors='replace', line_buffering=True)
        except Exception:
            try:
                st = open(fd, 'w', encoding='utf-8', errors='replace', buffering=1, closefd=False)
            except Exception:
                st = open(os.devnull, 'w')
            setattr(sys, name, st)
    sys.argv = [path] + extra
    sys.path.insert(0, os.path.dirname(path))
    runpy.run_path(path, run_name='__main__')


def main():
    if len(sys.argv) > 2 and sys.argv[1] == '--run-script':
        return run_script(sys.argv[2], sys.argv[3:])
    os.makedirs(RUNS, exist_ok=True)
    srv = ThreadingHTTPServer(('127.0.0.1', int(os.environ.get('OSS_PORT', '0'))), H)
    url = 'http://127.0.0.1:%d/' % srv.server_address[1]
    print('OpenSees Studio', APP_VERSION, '->', url, '| working folder:', HOME, flush=True)
    if '--no-gui' in sys.argv:
        return srv.serve_forever()
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    try:
        import webview  # pywebview: native window
        try:
            webview.settings['ALLOW_DOWNLOADS'] = True
        except Exception:
            pass
        webview.create_window('OpenSees Studio', url, width=1500, height=920, maximized=True)
        ico = os.path.join(HERE, 'icon.ico')
        try:
            webview.start(icon=ico if os.path.exists(ico) else None)
        except TypeError:   # older pywebview without the icon argument
            webview.start()
    except Exception:
        webbrowser.open(url)
        try:
            while True:
                time.sleep(3600)
        except KeyboardInterrupt:
            pass


if __name__ == '__main__':
    main()
