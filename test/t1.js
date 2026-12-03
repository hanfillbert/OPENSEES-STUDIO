global.window = globalThis; for (const f of ['model', 'geom', 'matlib', 'hinge', 'analysis']) require('../src/' + f + '.js');
const OS=globalThis.OS;
const M=OS.templateModel({nx:3,ny:2,ns:3,walls:'core'});
console.log('nodes',M.nodes.length,'frames',M.frames.length,'areas',M.areas.length);
const A=OS.buildAnalysis(M);
console.log(A.stats, 'mass', A.totalMass.toFixed(2), 'warn', A.warnings);
console.log('patterns', Object.fromEntries(Object.entries(A.patterns).map(([k,p])=>[k,[Object.keys(p.nodal).length,p.ele.length]])));
console.log('stories', A.stories.map(s=>[s.name,s.nodes.length,s.master]));
// total gravity per pattern
for (const [k,p] of Object.entries(A.patterns)){ let Fz=0; for(const v of Object.values(p.nodal)) Fz+=v[2];
 for(const r of p.ele){ const fr=A.frames.find(f=>f.tag===r[0]); const ax=fr.axes; const w=[0,1,2].map(i=>r[3]*ax.x[i]+r[1]*ax.y[i]+r[2]*ax.z[i]); Fz+=w[2]*fr.L;}
 console.log(k,'Fz total',Fz.toFixed(1));}
// test membrane slab
const M2=OS.templateModel({nx:2,ny:2,ns:1,walls:'none',slab:'SlabMembrane'});
const A2=OS.buildAnalysis(M2); console.log(A2.stats, A2.totalMass.toFixed(2));
for (const [k,p] of Object.entries(A2.patterns)){ let Fz=0; for(const v of Object.values(p.nodal)) Fz+=v[2];
 for(const r of p.ele){ const fr=A2.frames.find(f=>f.tag===r[0]); const ax=fr.axes; const w=[0,1,2].map(i=>r[3]*ax.x[i]+r[1]*ax.y[i]+r[2]*ax.z[i]); Fz+=w[2]*fr.L;}
 console.log(k,'Fz total',Fz.toFixed(1));}
// release
M2.frames.filter(f=>f.kind==='Beam').slice(0,2).forEach(f=>f.rel={i:[0,1,0],j:[0,1,0]});
M2.nodes[0].spring='SpringLinear';
const A3=OS.buildAnalysis(M2); console.log(A3.stats, A3.elements.filter(e=>e.role).map(e=>e.role).join(','));
require('fs').writeFileSync('test/A.json',JSON.stringify(A));
