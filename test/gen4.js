require('../src/model.js'); require('../src/geom.js'); require('../src/matlib.js'); require('../src/analysis.js');
const fs=require('fs'); const OS=globalThis.OS; OS.RUNNER_PY=fs.readFileSync(__dirname+'/../src/runner.py','utf8');
const M=OS.templateModel({ nx: 3, ny: 3, ns: 4, walls: 'core', name: 'Contoh-Gedung-4-Lantai' });
M.frameSections.forEach(s=>{ if(s.shape==='RectRC') s.behavior='Fiber'; });
M.settings.snaps=12;
const top=M.nodes.filter(n=>Math.abs(n.z-14.5)<1e-6)[0]; M.monitors=[{node:top.id,dof:'X',name:'MON1'}];
const a=OS.buildAnalysis(M); fs.writeFileSync(__dirname+'/C2.py',OS.RUNNER_PY.replace('__MODEL_JSON__',()=>JSON.stringify(a)));
fs.writeFileSync(__dirname+'/C2.model.json',JSON.stringify(M));
