require('../src/geom.js'); const Geo=globalThis.OS.Geo;
const nb=L=>Math.max(24,Math.ceil(L/0.25));
const R=[[0,0],[6,0],[6,8],[0,8]];
const t=Geo.tributary(R,[], 'two', nb); console.log('rect edge areas', t.map(e=>e.bins.reduce((a,b)=>a+b,0).toFixed(2)), 'expect 9,15,9,15');
const e0=t[0]; console.log('short edge profile w/q (peak should be 3 at mid):', e0.bins.map(b=>(b/(e0.L/e0.nb)).toFixed(2)).filter((_,i)=>i%4==0).join(' '));
const T=[[0,0],[6,0],[0,6]]; const tt=Geo.tributary(T,[], 'two', nb); console.log('tri areas', tt.map(e=>e.bins.reduce((a,b)=>a+b,0).toFixed(2)),'total',18);
const CW=R.slice().reverse(); console.log('cw areas', Geo.tributary(CW,[], 'two', nb).map(e=>e.bins.reduce((a,b)=>a+b,0).toFixed(2)), 'expect 15,9,15,9 (edges 8,6,8,6)');
const one=Geo.tributary([[0,0],[3,0],[3,12],[0,12]],[], 'one', nb); console.log('one-way', one.map(e=>e.bins.reduce((a,b)=>a+b,0).toFixed(2)),'expect 0,18,0,18');
for (const [nm,P,H] of [['tri',T,[]],['L',[[0,0],[6,0],[6,3],[3,3],[3,6],[0,6]],[]],['hole',[[0,0],[6,0],[6,6],[0,6]],[[[2,2],[4,2],[4,4],[2,4]]]],['rect',R,[]],['trap',[[0,0],[8,0],[6,4],[2,4]],[]]]){
 const m=Geo.meshPolygon(P,H,1); const A=m.tris.reduce((a,t)=>a+Geo.area2([m.pts[t[0]],m.pts[t[1]],m.pts[t[2]]]),0)+m.quads.reduce((a,q)=>a+Geo.area2(q.map(i=>m.pts[i])),0);
 const exact=Math.abs(Geo.area2(P))-H.reduce((a,h)=>a+Math.abs(Geo.area2(h)),0);
 console.log(nm,'pts',m.pts.length,'tris',m.tris.length,'quads',m.quads.length,'area',A.toFixed(4),'exact',exact);}
