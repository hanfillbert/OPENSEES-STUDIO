import json, pathlib
src = pathlib.Path(__file__).parent / 'src'
css = (src/'style.css').read_text(encoding='utf-8')
py = (src/'runner.py').read_text(encoding='utf-8')
js = ''.join((src/f).read_text(encoding='utf-8') + '\n' for f in ['model.js','xlsx.js','geom.js','matlib.js','hinge.js','analysis.js','view3d.js','ui.js','dialogs.js','edit.js','select.js','groups.js','design.js','autodesign.js','combogen.js','tables.js','tables2.js','designtables.js','report3d.js','report.js','labtest.js','specimen.js','specimen_edit.js','inspect.js','sectools.js','aisc_shapes.js','db.js','importer.js','post.js','post2.js','dcperf.js','gmtools.js','wizard.js','buildwiz.js','diag.js','ctxmenu.js','capdesign.js','quantity.js','optim.js','slabfound.js','existing.js','asce41.js','retrofit.js','fiberview.js','perf.js','batch.js','bench.js','versions.js','library.js','manual.js','local.js','splash.js','dash.js'])
import subprocess, datetime
try: sha = subprocess.run(['git', 'rev-parse', '--short', 'HEAD'], capture_output=True, text=True, cwd=pathlib.Path(__file__).parent).stdout.strip()
except Exception: sha = ''
build_id = datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%d %H:%M UTC') + (' · ' + sha if sha else '')
runner = 'window.OS = window.OS || {}; OS.BUILD_ID = ' + json.dumps(build_id) + '; OS.RUNNER_PY = ' + json.dumps(py) + '; OS.SPECIMEN_PY = ' + json.dumps((src/'specimen.py').read_text(encoding='utf-8')) + ';\nOS.LOGO_SVG = ' + json.dumps((src/'logo_svg.txt').read_text(encoding='utf-8').strip()) + ';\nOS.LOGOS = ' + json.dumps((src/'logos.b64').read_text(encoding='utf-8').strip()) + ';\n'
import urllib.parse
fav = urllib.parse.quote((src/'logo_svg.txt').read_text(encoding='utf-8').strip())
html = f'''<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>OpenSees Studio</title>\n<link rel="icon" href="data:image/svg+xml,{fav}">
<style>{css}</style></head>
<body><div style="padding:20px;font-family:sans-serif">Loading OpenSees Studio…</div>
<script>{runner}</script>
<script>{js}
window.addEventListener('DOMContentLoaded', () => OS.App.init());
window.addEventListener('DOMContentLoaded', () => {{ if (!window.OSS_NOSPLASH) OS.Splash.show(); }});
</script></body></html>'''
out = pathlib.Path(__file__).parent / 'dist'; out.mkdir(exist_ok=True)
(out/'index.html').write_text(html, encoding='utf-8')
print('built', len(html)//1024, 'KB')
