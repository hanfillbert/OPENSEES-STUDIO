// D8: import of load patterns, loads, load cases and combinations from the two text model formats
global.window = globalThis;
for (const f of ['model', 'geom', 'matlib', 'hinge', 'analysis']) require('../src/' + f + '.js');
const OS = globalThis.OS, assert = require('assert'); OS.h = () => null; OS.Dlg = {};
for (const f of ['db', 'importer']) require('../src/' + f + '.js');
const e2k = `$ CONTROLS
UNITS  "KN"  "M"  "C"
$ STORIES - IN SEQUENCE FROM TOP
STORY "Story1" HEIGHT 4
STORY "Base" ELEV 0
$ MATERIAL PROPERTIES
MATERIAL "C30" TYPE "Concrete" WEIGHTPERVOLUME 24
MATERIAL "C30" FC 30000
$ FRAME SECTIONS
FRAMESECTION "K40" MATERIAL "C30" SHAPE "Concrete Rectangular" D 0.4 B 0.4
FRAMESECTION "B30" MATERIAL "C30" SHAPE "Concrete Rectangular" D 0.5 B 0.3
$ SHELL PROPERTIES
SHELLPROP "S12" PROPTYPE "Slab" MATERIAL "C30" SLABTHICKNESS 0.12
$ POINT COORDINATES
POINT "1" 0 0
POINT "2" 6 0
POINT "3" 6 5
POINT "4" 0 5
$ LINE CONNECTIVITIES
LINE "C1" COLUMN "1" "1" 1
LINE "C2" COLUMN "2" "2" 1
LINE "C3" COLUMN "3" "3" 1
LINE "C4" COLUMN "4" "4" 1
LINE "B1" BEAM "1" "2" 0
LINE "B2" BEAM "3" "4" 0
$ AREA CONNECTIVITIES
AREA "F1" FLOOR 4 "1" "2" "3" "4" 0 0 0 0
$ POINT ASSIGNS
POINTASSIGN "1" "Base" RESTRAINT "UX UY UZ RX RY RZ"
POINTASSIGN "2" "Base" RESTRAINT "UX UY UZ RX RY RZ"
POINTASSIGN "3" "Base" RESTRAINT "UX UY UZ RX RY RZ"
POINTASSIGN "4" "Base" RESTRAINT "UX UY UZ RX RY RZ"
$ LINE ASSIGNS
LINEASSIGN "C1" "Story1" SECTION "K40"
LINEASSIGN "C2" "Story1" SECTION "K40"
LINEASSIGN "C3" "Story1" SECTION "K40"
LINEASSIGN "C4" "Story1" SECTION "K40"
LINEASSIGN "B1" "Story1" SECTION "B30"
LINEASSIGN "B2" "Story1" SECTION "B30"
$ AREA ASSIGNS
AREAASSIGN "F1" "Story1" SECTION "S12"
$ LOAD PATTERNS
LOADPATTERN "Dead"  TYPE  "Dead"  SELFWEIGHT  1
LOADPATTERN "SDL"  TYPE  "Super Dead"  SELFWEIGHT  0
LOADPATTERN "Live"  TYPE  "Live"  SELFWEIGHT  0
$ POINT OBJECT LOADS
POINTLOAD  "2"  "Story1"  TYPE "FORCE"  LC "Live"    FX 10 FZ -20
$ FRAME OBJECT LOADS
LINELOAD  "B1"  "Story1"  TYPE "UNIFF"  DIR "GRAV"  LC "SDL"  FVAL 5
LINELOAD  "B2"  "Story1"  TYPE "TRAPF"  DIR "GRAV"  LC "SDL"  FSTART 2 FEND 4 RDSTART 0 RDEND 1
LINELOAD  "B2"  "Story1"  TYPE "UNIFF"  DIR "2"  LC "SDL"  FVAL 1
$ SHELL OBJECT LOADS
SHELLLOAD  "F1"  "Story1"  TYPE "UNIFF"  DIR "GRAV"  LC "Live"  FVAL 2.5
$ LOAD CASES
LOADCASE "Dead"  TYPE  "Linear Static"  INITCOND  "PRESET"
LOADCASE "Dead"  LOADPAT  "Dead"  SF  1
LOADCASE "SDL"  TYPE  "Linear Static"  INITCOND  "PRESET"
LOADCASE "SDL"  LOADPAT  "SDL"  SF  1
LOADCASE "Live"  TYPE  "Linear Static"  INITCOND  "PRESET"
LOADCASE "Live"  LOADPAT  "Live"  SF  1
LOADCASE "Modal"  TYPE  "Modal - Eigen"  MAXMODES  6
LOADCASE "RSX"  TYPE  "Response Spectrum"
$ LOAD COMBINATIONS
COMBO "U1"  TYPE "Linear Add"
COMBO "U1"  LOADCASE "Dead"  SF 1.2
COMBO "U1"  LOADCASE "SDL"  SF 1.2
COMBO "U1"  LOADCASE "Live"  SF 1.6
COMBO "ENV"  TYPE "Envelope"
COMBO "ENV"  LOADCOMBO "U1"  SF 1
COMBO "S1"  TYPE "SRSS"
COMBO "S1"  LOADCASE "Dead"  SF 1
$ END OF MODEL FILE`;
const a = OS.Import.e2k(e2k, 'demo.e2k'), M = a.M;
assert.deepStrictEqual(M.patterns.map(p => [p.name, p.type, p.sw]), [['Dead', 'Dead', 1], ['SDL', 'SuperDead', 0], ['Live', 'Live', 0]]);
assert.strictEqual(M.loads.nodal.length, 1); assert.deepStrictEqual(M.loads.nodal[0].F, [10, 0, -20, 0, 0, 0]);
assert.strictEqual(M.loads.frame.length, 2, 'local-direction load skipped'); assert.strictEqual(M.loads.frame[1].w, 3); assert.strictEqual(M.loads.frame[0].dir, 'Gravity');
assert.strictEqual(M.loads.area.length, 1); assert.strictEqual(M.loads.area[0].q, 2.5);
assert.deepStrictEqual(M.cases.map(c => c.name), ['Dead', 'SDL', 'Live', 'Modal']); assert.strictEqual(M.cases[3].nModes, 6);
assert.deepStrictEqual(M.combos.map(c => [c.name, c.type, c.items.length]), [['U1', 'Linear', 3], ['ENV', 'Envelope', 1]]);
assert(a.report.some(r => /Response Spectrum/.test(r)) && a.report.some(r => /SRSS/.test(r)) && a.report.some(r => /local direction/.test(r)), a.report.join('\n'));
// the analysis model takes the loads: total gravity of SDL = 5·6 + 3·6 = 48 kN
const A = OS.buildAnalysis(OS.clone(M)); assert(A.patterns && Object.keys(A.patterns).length >= 3, 'patterns built');

const s2k = `TABLE:  "PROGRAM CONTROL"
   CurrUnits="KN, m, C"
TABLE:  "MATERIAL PROPERTIES 01 - GENERAL"
   Material=C30   Type=Concrete
TABLE:  "MATERIAL PROPERTIES 03B - CONCRETE DATA"
   Material=C30   Fc=30000
TABLE:  "FRAME SECTION PROPERTIES 01 - GENERAL"
   SectionName=B30   Material=C30   Shape=Rectangular   t3=0.5   t2=0.3
TABLE:  "JOINT COORDINATES"
   Joint=1   CoordSys=GLOBAL   CoordType=Cartesian   XorR=0   Y=0   Z=0
   Joint=2   CoordSys=GLOBAL   CoordType=Cartesian   XorR=6   Y=0   Z=0
TABLE:  "CONNECTIVITY - FRAME"
   Frame=1   JointI=1   JointJ=2
TABLE:  "FRAME SECTION ASSIGNMENTS"
   Frame=1   AnalSect=B30
TABLE:  "JOINT RESTRAINT ASSIGNMENTS"
   Joint=1   U1=Yes   U2=Yes   U3=Yes   R1=Yes   R2=Yes   R3=Yes
   Joint=2   U1=Yes   U2=Yes   U3=Yes   R1=Yes   R2=Yes   R3=Yes
TABLE:  "LOAD PATTERN DEFINITIONS"
   LoadPat=DEAD   DesignType=Dead   SelfWtMult=1
   LoadPat=LIVE   DesignType=Live   SelfWtMult=0
TABLE:  "JOINT LOADS - FORCE"
   Joint=2   LoadPat=LIVE   CoordSys=GLOBAL   F1=0   F2=0   F3=-15   M1=0   M2=0   M3=0
TABLE:  "FRAME LOADS - DISTRIBUTED"
   Frame=1   LoadPat=DEAD   CoordSys=GLOBAL   Type=Force   Dir=Gravity   DistType=RelDist   RelDistA=0   RelDistB=1   FOverLA=4   FOverLB=4
TABLE:  "LOAD CASE DEFINITIONS"
   Case=DEAD   Type=LinStatic
   Case=LIVE   Type=LinStatic
   Case=MODAL   Type=LinModal
TABLE:  "CASE - STATIC 1 - LOAD ASSIGNMENTS"
   Case=DEAD   LoadType="Load pattern"   LoadName=DEAD   LoadSF=1
   Case=LIVE   LoadType="Load pattern"   LoadName=LIVE   LoadSF=1
TABLE:  "COMBINATION DEFINITIONS"
   ComboName=C1   ComboType="Linear Additive"   CaseType="Linear Static"   CaseName=DEAD   ScaleFactor=1.2
   ComboName=C1   CaseType="Linear Static"   CaseName=LIVE   ScaleFactor=1.6
END TABLE DATA`;
const b = OS.Import.s2k(s2k, 'demo.s2k'), N = b.M;
assert.deepStrictEqual(N.patterns.map(p => p.name), ['DEAD', 'LIVE']); assert.strictEqual(N.loads.frame[0].w, 4); assert.strictEqual(N.loads.nodal[0].F[2], -15);
assert.deepStrictEqual(N.cases.map(c => [c.name, c.type]), [['DEAD', 'LinearStatic'], ['LIVE', 'LinearStatic'], ['MODAL', 'Modal']]);
assert.deepStrictEqual(N.combos[0].items, [{ c: 'DEAD', sf: 1.2 }, { c: 'LIVE', sf: 1.6 }]);
// units: kip, ft → kN, m for a line load
const s2 = OS.Import.s2k(s2k.replace('CurrUnits="KN, m, C"', 'CurrUnits="Kip, ft, F"'), 'u.s2k').M; assert(Math.abs(s2.loads.frame[0].w - 4 * 4.44822 / 0.3048) < 1e-3);
console.log('importloads OK —', a.report.join(' | '));
