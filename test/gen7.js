// Tahap 2: IDA, bidirectional TH + free vibration tail, cyclic pushover
require('../src/model.js'); require('../src/geom.js'); require('../src/matlib.js'); require('../src/hinge.js'); require('../src/analysis.js');
const fs=require('fs'); const OS=globalThis.OS; OS.RUNNER_PY=fs.readFileSync(__dirname+'/../src/runner.py','utf8');
const M=OS.templateModel({nx:2,ny:1,ns:2,walls:'none',slab:'none',name:'T2'});
const gm=(n,f)=>({name:n,type:'TH',dt:0.02,units:'g',values:Array.from({length:300},(_,i)=>0.3*Math.sin(2*Math.PI*f*i*0.02)*Math.exp(-i/200))});
M.functions.push(gm('GM-A',1.5),gm('GM-B',2.5),gm('GM-C',0.8));
M.cases=M.cases.filter(c=>['DEAD','MODAL','GRAV-NL','PUSH-X','NLTHA-X'].includes(c.name));
const th=M.cases.find(c=>c.name==='NLTHA-X'); Object.assign(th,{func:'GM-A',func2:'GM-B',dir2:'Y',scale2:0.8,tail:1.0,steps:300,dt:0.02});
const po=M.cases.find(c=>c.name==='PUSH-X'); Object.assign(po,{protocol:'cyclic',amps:'0.25 0.5 1.0',cycles:1,steps:120});
M.cases.push({name:'IDA-X',type:'IDA',prev:'GRAV-NL',dir:'X',records:'GM-A, GM-B, GM-C',im:'Sa',levels:'0.2 0.5 1.0 1.5',T1:0,damping:0.05,collapseDrift:0.1,parallel:2,run:'ya'});
const a=OS.buildAnalysis(M); console.log(a.stats,a.warnings);
fs.writeFileSync(__dirname+'/t2.py',OS.RUNNER_PY.replace('__MODEL_JSON__',()=>JSON.stringify(a))); fs.writeFileSync(__dirname+'/t2.model.json',JSON.stringify(M));
