# Minimal mock of OpenSeesPy used only to dry-run the generated runner (plumbing test).
import math
S = {}
def _r(): S.clear(); S.update(nodes={}, ele={}, fixed=set(), mats=set(), secs=set(), integ=set(), transf=set(), t=0.0, loads=0, nd=set())
_r()
def wipe(): _r()
def model(*a): assert a[:4]==('basic','-ndm',3,'-ndf'),a
def node(t,x,y,z): assert t not in S['nodes']; S['nodes'][t]=(x,y,z)
def fix(t,*r): assert t in S['nodes'] and len(r)==6; S['fixed'].add(t)
def uniaxialMaterial(tp,t,*a):
    need={'Elastic':1,'Concrete02':7,'Concrete01':4,'Steel02':6,'Steel01':3,'ElasticPP':(1,3),'ElasticPPGap':3,'ENT':1,'Hysteretic':(16,17,18),
          'Concrete04':(5,7,8),'ReinforcingSteel':6,'SteelMPF':(8,12),'ModIMKPeakOriented':23,'IMKPeakOriented':23,'Pinching4':(28,39),'BoucWen':9,'ViscousDamper':(3,9),'MultiLinear':None,'MinMax':5,'Fatigue':5,'ImpactMaterial':4,
          'Concrete06':9,'Concrete07':8,'ConcreteCM':(9,11),'ConcreteD':(7,9),'FRPConfinedConcrete02':(6,9,11),'Concrete02IS':(5,8),'Concrete01WithSITC':(4,5),'ASDConcrete1D':(5,7),'Multiplier':2,'FRPConfinedConcrete':18,'ConfinedConcrete01':None}
    n=need[tp]
    if tp=='MultiLinear': assert len(a)>=2 and len(a)%2==0,a
    elif tp=='ConfinedConcrete01': assert a[0] in ('S1','S2','S3','S4a','S4b','S5','R','C') and a[3] in ('-epscu','-gamma'),a
    elif tp=='Multiplier': assert a[0] in S['mats'],a
    elif tp=='MinMax': assert a[0] in S['mats'] and a[1]=='-min' and a[3]=='-max',a
    elif tp=='Fatigue': assert a[0] in S['mats'] and a[1]=='-E0' and a[3]=='-m',a
    elif tp=='Pinching4': assert len(a) in (28,39) and a[-1] in ('cycle','energy'),a
    else: assert (len(a) in n) if isinstance(n,tuple) else len(a)==n,(tp,len(a),a)
    S['mats'].add(t)
def nDMaterial(tp,t,*a): S['nd'].add(t)
def section(tp,t,*a):
    if tp=='Fiber': assert a[0]=='-GJ'
    if tp=='LayeredShell': assert len(a)==1+2*a[0]; [ (_ for _ in ()).throw(AssertionError('nd')) for k in range(a[0]) if a[1+2*k] not in S['nd']]
    if tp=='ElasticMembranePlateSection': assert len(a)==4
    if tp=='Elastic': assert len(a)==6 and all(x>0 for x in a),a
    S['secs'].add(t)
def patch(kind,mat,*a):
    assert mat in S['mats']; assert len(a)==(6 if kind=='rect' else 8),(kind,a)
def fiber(y,z,A,m): assert m in S['mats'] and A>0
def beamIntegration(tp,t,*a):
    if tp=='HingeRadau': assert len(a)==5 and a[0] in S['secs'] and a[2] in S['secs'] and a[4] in S['secs'] and a[1]>0 and a[3]>0,a
    else: assert len(a)==2 and a[0] in S['secs']
    S['integ'].add(t)
def geomTransf(tp,t,*v): assert (len(v)==3 or (len(v)==10 and v[3]=='-jntOffset')) and tp in('Linear','PDelta','Corotational'),v; S['transf'].add(t)
def element(tp,t,*a):
    assert t not in S['ele']
    if tp=='elasticBeamColumn': assert len(a)==9 and a[8] in S['transf'] and all(x>0 for x in a[2:8]),a
    elif tp in ('forceBeamColumn','dispBeamColumn'): a=a[:4] if len(a)>4 and a[4]=='-iter' else a; assert len(a)==4 and a[2] in S['transf'] and a[3] in S['integ']
    elif tp.startswith('Shell') or tp=='ASDShellQ4': assert len(a)==(4 if tp in ('ShellDKGT','ShellNLDKGT') else 5) and a[-1] in S['secs'],(tp,a)
    elif tp in ('Truss','corotTruss'): assert len(a)==4 and a[2]>0 and a[3] in S['mats'],a
    elif tp=='MVLEM_3D':
        m_=a[4]; i=5; assert a[i]=='-thick' and a[i+1+m_]=='-width' and a[i+2+2*m_]=='-rho' and a[i+3+3*m_]=='-matConcrete' and a[i+4+4*m_]=='-matSteel' and a[i+5+5*m_]=='-matShear',a
        assert all(x in S['mats'] for x in a[i+4+3*m_:i+4+4*m_]+a[i+5+4*m_:i+5+5*m_]) and a[i+6+5*m_] in S['mats'],a
    elif tp in ('elastomericBearingPlasticity','singleFPBearing'):
        k=a.index('-P'); assert a[k:k+8:2]==('-P','-T','-My','-Mz') and all(x in S['mats'] for x in a[k+1:k+8:2]) and a[k+8]=='-orient' and len(a)==k+15,a
        assert (k==7) if tp=='elastomericBearingPlasticity' else (k==5 and a[2] in S.setdefault('frn',set())),(tp,a)
    elif tp=='zeroLengthSection': assert len(a)==3 and a[2] in S['secs']
    elif tp=='SFI_MVLEM_3D':
        m_=a[4]; i=5; assert a[i]=='-thick' and a[i+1+m_]=='-width' and a[i+2+2*m_]=='-mat' and all(x in S['nd'] for x in a[i+3+2*m_:i+3+3*m_]) and a[i+3+3*m_]=='-CoR',a
    else:
        i=a.index('-mat'); j=a.index('-dir'); assert j-i-1==len(a)-j-1 and all(m in S['mats'] for m in a[i+1:j]),a
    for n in a[:(3 if tp in ('ShellDKGT','ShellNLDKGT') else 4) if (tp.startswith('Shell') or tp=='ASDShellQ4') else 2]: assert n in S['nodes'],(tp,t,n)
    S['ele'][t]=tp
def rigidDiaphragm(d,m,*s): assert d==3 and m in S['nodes'] and all(x in S['nodes'] for x in s)
def mass(t,*m): assert t in S['nodes'] and len(m)==6
for _n in ['eleResponse_unused','constraints','numberer','test','algorithm','integrator','analysis','wipeAnalysis','rayleigh','beamIntegration2']:
    globals()[_n]=lambda *a,**k: None
def system(s): pass
def timeSeries(*a): pass
def pattern(*a): pass
def load(t,*F): assert t in S['nodes'] and len(F)==6; S['loads']+=1
def eleLoad(*a): assert a[0]=='-ele' and a[1] in S['ele'] and a[3]=='-beamUniform' and len(a)==7,a
def loadConst(*a): S['t']=0.0
def analyze(n=1,dt=0.0): S['t']+= dt*n if dt else 1.0/ max(1,n); return 0
def reactions(): pass
def getTime(): return S['t']
def nodeDisp(t,dof=None):
    x,y,z=S['nodes'][t]; v=[0.001*z*(1+0.1*math.sin(S['t'])),0.0005*z,-0.0001*z,0,0,0]
    return v if dof is None else v[dof-1]
def nodeReaction(t,dof=None):
    v=[-10.0,-5.0,100.0,0,0,0] if t in S['fixed'] else [0]*6
    return v if dof is None else v[dof-1]
def eleResponse(t,*a):
    what=a[0]
    if what=='plasticDeformation': assert S['ele'].get(t)=='forceBeamColumn'; return [0.0, 0.004*abs(math.sin(t+S['t'])), 0.002*S['t']%0.03, 0.001, 0.0, 0.0]
    if what=='deformation': return [0.0,0.0,0.0,0.01*abs(math.sin(t+S['t'])),0.006,0.003*S['t']%0.05]
    if what=='Fiber_Strain': return [0.003*math.sin(t+k+S['t']) for k in range(8)]
    if what=='axialForce': return [100*math.sin(t+S['t'])]
    if what=='localForce': return [float(i+1)*(1+0.3*math.sin(t)) for i in range(12)]
    if what=='section': return [0.0005*math.sin(t+S['t']), 0.004*math.cos(t), 0.002*math.sin(2*t)]
    if what=='forces':
        n={'ShellMITC4':4,'ShellDKGQ':4,'ShellDKGT':3}.get(S['ele'].get(t),2); return [math.sin(t+i) for i in range(6*n)]
    if what=='strains' and S['ele'].get(t)=='ShellDKGT': return []
    if what in ('stresses','strains'):
        k=1.0 if what=='stresses' else 1e-4
        return [k*(50*math.sin(t+g)+ (i*7)%13 - 6) for g in range(4) for i in range(8)]
    return [1.0,2.0]
def eigen(*a):
    n=a[-1]; return [(2*math.pi/(0.6/(k+1)))**2 for k in range(n)]
def nodeEigenvector(t,k,dof=None):
    x,y,z=S['nodes'][t]; v=[math.sin(z/3*k)*(k%2), math.sin(z/3*k)*((k+1)%2), 0,0,0,0]
    return v if dof is None else v[dof-1]
def version(): return 'mock'

_tm={'tag':None,'e':0.0}
def testUniaxialMaterial(tag): assert tag in S['mats']; _tm['tag']=tag
def setStrain(e): _tm['e']=e
def getStress(): return 200000.0*_tm['e']
def getLoadFactor(p): return 100.0*S['t']
def getEleTags(): return list(S['ele'])
def nodeAccel(t,d=None):
    v=[0.5*math.sin(S['t']*7+t+k) for k in range(6)]
    return v[d-1] if d else v

def frictionModel(tp,t,*a): assert tp=='Coulomb' and len(a)==1; S.setdefault('frn',set()).add(t)
def getNodeTags(): return sorted(S['nodes'])
def testIter(): import math; return 2+int(3*abs(math.sin(S['t']*7)))
def testNorm(): import math; return [1e-3, 1e-7*(1+abs(math.sin(S['t'])))]
def region(*a): pass
