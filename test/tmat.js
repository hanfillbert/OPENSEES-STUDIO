require('../src/model.js'); require('../src/matlib.js'); const OS=globalThis.OS, Mat=OS.Mat;
const ms=OS.defaultMaterials(); const c=ms[0], r=ms[2];
// monotonic checks
const mono=(m,e)=>{const o=Mat.create(Mat.uniax(m));let s;for(let k=1;k<=200;k++){s=o.set(e*k/200);o.commit();}return s.s/1000;};
console.log('Concrete02 at ec0: ',mono(c,-0.002).toFixed(2),'MPa (expect -30)', ' at ecu:',mono(c,-0.0035).toFixed(2),'(expect -6)', 'tension peak ft=3 at', (3000/(2*30000/0.002)).toExponential(2), '->', mono(c,0.0001).toFixed(3));
console.log('Steel02 at 2εy:',mono(r,2*420/200000).toFixed(1),'(≈420+)', ' at 0.05:',mono(r,0.05).toFixed(1),'(≈420+0.01*200000*(0.05-0.0021)=515.8)');
const c1=Object.assign({},c,{model:'Concrete01'}); console.log('Concrete01 at ec0:',mono(c1,-0.002).toFixed(2), ' tension:',mono(c1,0.001));
const s1=Object.assign({},r,{model:'Steel01'}); console.log('Steel01 at 0.05:',mono(s1,0.05).toFixed(1));
// cyclic: stresses bounded, check stress at reversal
const t=Mat.test(r); console.log('Steel02 cyclic pts',t.x.length,'max',Math.max(...t.y).toFixed(1),'min',Math.min(...t.y).toFixed(1));
const tc=Mat.test(c); console.log('Concrete02 cyclic min',Math.min(...tc.y).toFixed(2),'max',Math.max(...tc.y).toFixed(3));
const tc1=Mat.test(c1); console.log('Concrete01 cyclic min',Math.min(...tc1.y).toFixed(2),'max',Math.max(...tc1.y).toFixed(3));
// section M-phi
const M=OS.newEmptyModel(); const s=M.frameSections[0];
const mp=Mat.momentCurvature(M,s,0,'z',0.05,'mono',1); console.log('K400 M-phi P=0 Mmax',Math.max(...mp.y).toFixed(1),'kNm, fibers',mp.fibers);
const mp2=Mat.momentCurvature(M,s,-1000,'z',0.05,'mono',1); console.log('P=-1000 Mmax',Math.max(...mp2.y).toFixed(1));
// hand estimate: 4D19 each face: As=4*283.5=1134mm2, d=400-40-10-9.5=340.5; Mn≈As fy (d-a/2), a=As fy/(0.85 fc b)=1134*420/(0.85*30*400)=46.7 -> Mn=1134*420*(340.5-23.4)/1e6=151 kNm
console.log('hand Mn ~151 kNm (single-reinforced estimate); with compression steel and Steel02 hardening expect a bit higher');
const pm=Mat.interaction(M,s,'z'); const Ns=pm.map(p=>p[1]); console.log('PM: Nmin',Math.min(...Ns).toFixed(0),'Nmax',Math.max(...Ns).toFixed(0), 'Mmax',Math.max(...pm.map(p=>p[0])).toFixed(0));
console.log('hand P0 = 0.85*30*(400*400-3405)+420*3405 =', ((0.85*30*(160000-12*283.5)+420*12*283.5)/1000).toFixed(0),'kN (envelope uses full fc, conf core K=1.3)');
