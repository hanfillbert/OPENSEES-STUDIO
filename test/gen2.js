require('../src/model.js'); require('../src/geom.js'); require('../src/matlib.js'); require('../src/analysis.js');
const fs=require('fs'); const OS=globalThis.OS;
OS.RUNNER_PY=fs.readFileSync(__dirname+'/../src/runner.py','utf8');
const M=OS.templateModel({ nx: 3, ny: 3, ns: 4, walls: 'core', name: 'Contoh-Gedung-4-Lantai' });
const a=OS.buildAnalysis(M); const py=OS.RUNNER_PY.replace('__MODEL_JSON__',()=>JSON.stringify(a));
fs.writeFileSync(__dirname+'/Contoh.py',py);
