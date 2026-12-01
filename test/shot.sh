#!/bin/bash
# usage: shot.sh name "js actions"
name=$1; js=$2
python3 - "$name" "$js" <<'PY'
import sys,pathlib
name,js=sys.argv[1],sys.argv[2]
h=pathlib.Path('dist/index.html').read_text()
h=h.replace("window.addEventListener('DOMContentLoaded', () => OS.App.init());","window.addEventListener('DOMContentLoaded', () => { window.OSS_NOSPLASH=true; try{localStorage.clear()}catch(e){}; OS.App.init(); setTimeout(async()=>{ try{ "+js+" }catch(e){ console.error('TESTERR '+e.message+' '+e.stack) } }, 400); });")
pathlib.Path(f'test/{name}.html').write_text(h)
PY
timeout 60 google-chrome --headless=new --no-sandbox --disable-gpu --allow-file-access-from-files --enable-logging=stderr --v=0 --window-size=${W:-1440},${H:-880} --virtual-time-budget=${VT:-4000} --screenshot=test/$name.png file://$PWD/test/$name.html 2>&1 | grep -E "CONSOLE|TESTERR|Uncaught|Error" | grep -v -E "dbus|gpu|GPU|Fontconfig|viz" | head -20
echo "shot test/$name.png"
