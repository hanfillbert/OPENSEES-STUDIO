require('../src/model.js'); require('../src/geom.js'); require('../src/matlib.js'); require('../src/analysis.js');
const OS=globalThis.OS;
const tot=(A)=>{const r={};for(const [k,p] of Object.entries(A.patterns)){let Fz=0;for(const v of Object.values(p.nodal))Fz+=v[2];for(const e of p.ele){const fr=A.frames.find(f=>f.tag===e[0]);const ax=fr.axes;Fz+=(e[3]*ax.x[2]+e[1]*ax.y[2]+e[2]*ax.z[2])*fr.L;}r[k]=+Fz.toFixed(1);}return r;};
for (const sl of ['Slab120','SlabMembrane']){
 const M=OS.templateModel({nx:3,ny:2,ns:2,walls:'core',slab:sl}); const A=OS.buildAnalysis(M);
 console.log(sl, A.stats,'mass',(A.totalMass*9.81).toFixed(0), tot(A), A.warnings);}
// triangle slab + L-shaped slab + opening
const M=OS.templateModel({nx:2,ny:2,ns:1,walls:'none',slab:'none'});
const z=4, N=(x,y)=>OS.getNode(M,x,y,z);
OS.addArea(M,[N(0,0),N(6,0),N(0,6)],'SlabMembrane','Slab');
OS.addArea(M,[N(6,0),N(12,0),N(12,12),N(0,12),N(0,6),N(6,6)],'Slab120','Slab');
OS.addArea(M,[N(8,8),N(10,8),N(10,10),N(8,10)],null,'Opening');
M.areas.forEach(a=>{ if(a.kind==='Slab') M.loads.area.push({area:a.id,pat:'Live',q:2})});
const A=OS.buildAnalysis(M); console.log('poly',A.stats,tot(A),'expect Live = 2*(18+108-4)=244', A.warnings, 'tri els', A.elements.filter(e=>e.type==='ShellDKGT').length);
// profile check on triangle membrane: hypotenuse beam? only legs have beams (x=0 and y=0 grid lines). hypotenuse uncovered -> corners
