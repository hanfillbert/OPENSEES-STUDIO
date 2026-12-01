require('../src/model.js'); require('../src/geom.js'); require('../src/matlib.js'); require('../src/analysis.js');
const fs=require('fs'); const OS=globalThis.OS;
const kind=process.argv[2]||'core';
const M=OS.templateModel({nx:3,ny:2,ns:3,walls:kind, slab: kind==='membrane'?'SlabMembrane':'Slab120'});
if(kind==='layered'){ M.shellSections.find(s=>s.name==='Wall250').model='ShellLayered'; M.frameSections.forEach(s=>{if(s.shape==='RectRC')s.behavior='Fiber'}); }
if(kind==='membrane'){ M.nodes.filter(n=>n.z===0).slice(0,2).forEach(n=>{n.restraint=[0,0,0,0,0,0];n.spring='IsolatorBilinear'}); M.frames.filter(f=>f.kind==='Beam').slice(0,3).forEach(f=>f.rel={i:[0,1,0],j:[0,1,0]});
  M.frameSections.push({name:'Pipe', shape:'Pipe', mat:'BJ41', D:168, t:7, behavior:'Fiber', mod:{A:1,I2:1,I3:1,J:1}});
  const a=M.nodes.find(n=>n.z===0&&n.x===0&&n.y===0), b=M.nodes.find(n=>Math.abs(n.z-4)<1e-6&&n.x===6&&n.y===0); OS.addFrame(M,a,b,'Pipe','Brace');}
const A=OS.buildAnalysis(M);
const py=fs.readFileSync(__dirname+'/../src/runner.py','utf8').replace('__MODEL_JSON__',JSON.stringify(A));
fs.writeFileSync(__dirname+'/out_'+kind+'.py',py); console.log(kind, A.stats, A.warnings);
