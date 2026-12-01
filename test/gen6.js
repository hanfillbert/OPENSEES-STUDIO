// v0.4: all new material models, element formulations (force/disp, HingeRadau) and lumped hinges (IMK)
require('../src/model.js'); require('../src/geom.js'); require('../src/matlib.js'); require('../src/hinge.js'); require('../src/analysis.js');
const fs=require('fs'); const OS=globalThis.OS; OS.RUNNER_PY=fs.readFileSync(__dirname+'/../src/runner.py','utf8');
const variant=process.argv[2]||'hr';
const M=OS.templateModel({nx:2,ny:2,ns:3,walls:'none',slab:'none',name:'V4'+variant});
const add=(o)=>{M.materials.push(Object.assign({type:'Uniaxial',E:1e4},o));};
add({name:'IMK',model:'ModIMKPeakOriented',K0:60000,My_Plus:250,My_Neg:-250});
add({name:'P4',model:'Pinching4'}); add({name:'BW',model:'BoucWen'}); add({name:'ML',model:'MultiLinear',pts:'0.002 200 0.01 250 0.05 260'});
add({name:'VD',model:'ViscousDamper'}); add({name:'MM',model:'MinMax',inner:'IMK',minStrain:-0.1,maxStrain:0.1});
M.materials.push({name:'C04',type:'Concrete',model:'Concrete04',fc:35,E:27800,nu:0.2,gamma:24,ec0:0.002,ecu:0.004,ftRatio:0.1,et:0.0002,beta:0.1});
M.materials.push({name:'RS',type:'Rebar',model:'ReinforcingSteel',fy:420,fu:550,E:200000,Esh:4000,eps_sh:0.01,eps_ult:0.1,nu:0.3,gamma:78.5});
M.materials.push({name:'MPF',type:'Rebar',model:'SteelMPF',fy:420,fyn:420,E:200000,b:0.01,bn:0.01,R0:20,cR1:0.925,cR2:0.15,nu:0.3,gamma:78.5});
const K=M.frameSections.find(s=>s.name==='K400x400'), B=M.frameSections.find(s=>s.name==='B300x500');
if(variant==='hr'){ Object.assign(K,{mat:'C04',rebarMat:'RS',integ:'HingeRadau',lp:200,acNr:0.15,acRho:0.006}); Object.assign(B,{behavior:'Hinge',hingeMat:'IMK'}); }
if(variant==='disp'){ Object.assign(K,{rebarMat:'MPF',elem:'disp'}); Object.assign(B,{behavior:'Fiber',shape:'RectRC',rebarMat:'BJTS420',cover:40,nbH:3,nbB:3,dia:19,tie:10,acType:'RC-Beam'}); }
M.cases=M.cases.filter(c=>['DEAD','MODAL','GRAV-NL','PUSH-X','NLTHA-X'].includes(c.name));
const a=OS.buildAnalysis(M); console.log(variant,a.stats,a.warnings,'hinges',a.hinges.length, a.hinges[0]&&a.hinges[0].ac);
fs.writeFileSync(__dirname+'/v4'+variant+'.py',OS.RUNNER_PY.replace('__MODEL_JSON__',()=>JSON.stringify(a)));
if(variant==='hr'){ // infill panels on the base story, frame direction X, plus a pushover in X
  M.shellSections.push({name:'Bata',kind:'Wall',model:'Infill',t:150,mat:'fc25',fm:4,Em:2200,em:0,eu:0.008});
  const z1=M.stories.slice().sort((a,b)=>a.elev-b.elev)[1].elev; const N=(x,y,z)=>OS.getNode(M,x,y,z);
  const xs=[...new Set(M.nodes.map(n=>n.x))].sort((a,b)=>a-b);
  OS.addArea(M,[N(xs[0],0,0),N(xs[1],0,0),N(xs[1],0,z1),N(xs[0],0,z1)],'Bata','Wall');
  const b=OS.buildAnalysis(M); console.log('infill', b.infills, b.warnings);
  fs.writeFileSync(__dirname+'/v4inf.py',OS.RUNNER_PY.replace('__MODEL_JSON__',()=>JSON.stringify(b)));
}
