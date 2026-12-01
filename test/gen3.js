// examples through the same code path as the browser (ui.js examples need window; replicate here)
globalThis.window=globalThis; require('../src/model.js'); require('../src/geom.js'); require('../src/matlib.js'); require('../src/analysis.js');
const fs=require('fs'); const OS=globalThis.OS; OS.RUNNER_PY=fs.readFileSync(__dirname+'/../src/runner.py','utf8');
// minimal stubs so ui.js can load for examplePortal / exampleIsolated
globalThis.document={querySelector:()=>null}; require('../src/ui.js');
for (const [nm,M] of [['portal',OS.examplePortal()],['iso',OS.exampleIsolated()]]){
  const a=OS.buildAnalysis(M); console.log(nm,a.stats,'mass',a.totalMass.toFixed(1),a.warnings);
  fs.writeFileSync(__dirname+'/ex_'+nm+'.py',OS.RUNNER_PY.replace('__MODEL_JSON__',()=>JSON.stringify(a)));
}
