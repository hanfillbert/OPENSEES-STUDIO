global.window = globalThis; for (const f of ['model', 'geom', 'matlib', 'hinge', 'analysis']) require('../src/' + f + '.js');
const OS=globalThis.OS;
for (const ms of [{selfWeight:true,patterns:[]},{selfWeight:false,patterns:[{pat:'SIDL',sf:1}]},{selfWeight:false,patterns:[{pat:'Live',sf:1}]}]){
const M2=OS.templateModel({nx:2,ny:2,ns:1,walls:'none',slab:'SlabMembrane'}); M2.massSource=Object.assign(ms,{dirs:[true,true,false]});
const A2=OS.buildAnalysis(M2); console.log(JSON.stringify(ms.patterns), (A2.totalMass*9.81).toFixed(1));}
