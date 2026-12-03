/* OpenSees Studio — uniaxial material library
   - one place that turns a material definition into the exact OpenSees uniaxialMaterial arguments
   - JavaScript ports of the OpenSees state determination for Elastic, ElasticPP, Steel01, Steel02,
     Concrete01 and Concrete02 (same branches and history variables as the OpenSees C++ sources),
     used for the interactive hysteresis / moment–curvature previews.
   Every preview can be checked against OpenSees itself: the generated runner repeats the same
   strain protocols with testUniaxialMaterial / zeroLengthSection and stores the curves. */
(function (G) {
  const OS = G.OS = G.OS || {};
  const MPA = 1000;
  const Mat = OS.Mat = {};

  // ---------- catalogue (what the Define › Material dialog offers) ----------
  Mat.models = {
    // FRPConfinedConcrete02: the documentation lists ec0 / ecu as positive, but OpenSees 3.8 returns ~0 compressive stress then;
    // with ec0 and ecu NEGATIVE it works (CI 'Concrete materials', Dec 2026), so they are sent negative.
    Concrete: ['Concrete02', 'Concrete01', 'Concrete04', 'Concrete06', 'Concrete07', 'ConcreteCM', 'ConcreteD', 'FRPConfinedConcrete02', 'Concrete02IS', 'Concrete01WithSITC', 'ASDConcrete1D', 'Elastic'],
    Rebar: ['Steel02', 'Steel01', 'SteelMPF', 'ReinforcingSteel', 'Dodd_Restrepo', 'Steel4', 'Elastic'],
    Steel: ['Steel02', 'Steel01', 'SteelMPF', 'Steel4', 'UVCuniaxial', 'SteelFractureDI', 'Hardening', 'Elastic'],
    Uniaxial: ['Elastic', 'ElasticPP', 'Steel01', 'Steel02', 'Hysteretic', 'IMKPeakOriented', 'ModIMKPeakOriented', 'Pinching4', 'BoucWen', 'MultiLinear', 'ViscousDamper', 'ElasticPPGap', 'ENT', 'MinMax', 'Concrete01', 'Concrete02', 'Concrete04', 'SteelMPF', 'Steel4', 'UVCuniaxial', 'SteelFractureDI', 'Hardening'],
  };
  // UVCuniaxial parameters calibrated by Hartloper, de Castro e Sousa & Lignos (2021) on true stress–strain coupon tests
  // (OpenSees wiki, UVCuniaxial page; 2 backstresses). E in MPa (table gives GPa), stresses MPa. Values are for the tested samples.
  Mat.uvcPresets = {
    'A992 Gr. 50 (W14X82 web)': [210740, 378.83, 122.63, 19.74, 143.49, 248.14, 31638.00, 277.32, 1548.60, 9.04],
    'A992 Gr. 50 (W14X82 flange)': [191020, 373.72, 141.47, 15.20, 135.95, 211.16, 25621.00, 235.12, 942.18, 3.16],
    'A500 Gr. B (HSS305X16)': [191210, 324.09, 228.02, 0.11, 50.41, 270.40, 17707.00, 207.18, 1526.20, 6.22],
    'S355J2+N (25 mm plate)': [197410, 338.80, 134.34, 14.71, 133.75, 229.25, 26242.00, 199.04, 2445.30, 11.66],
    'S355J2+N (50 mm plate)': [185970, 332.18, 120.48, 8.14, 93.15, 261.75, 21102.00, 173.60, 2300.60, 10.42],
    'S355J2+N (HEB500 flange)': [192130, 315.04, 138.01, 11.36, 96.16, 223.66, 18587.84, 257.31, 1351.98, 6.52],
    'S355J2+N (HEB500 web)': [199680, 334.94, 139.32, 14.07, 120.33, 274.73, 28528.03, 315.17, 2569.45, 24.68],
    'S460NL (25 mm plate)': [187610, 439.20, 97.35, 14.02, 136.64, 226.40, 26691.00, 188.75, 2892.40, 10.44],
    'S690QL (25 mm plate)': [188630, 685.39, 0.11, 0.11, 132.30, 285.15, 34575.00, 185.16, 3154.20, 20.14],
    'BCP325 (22 mm plate)': [178610, 368.03, 112.25, 10.78, 105.95, 221.92, 20104.00, 200.43, 2203.00, 11.76],
    'BCR295 (HSS350X22)': [178740, 412.21, 0.09, 0.09, 103.30, 212.83, 20750.59, 225.26, 1245.04, 2.09],
    'HYP400 (27 mm plate)': [189360, 454.46, 62.63, 16.57, 109.28, 145.74, 13860.00, 141.61, 1031.10, 3.53],
  };
  Mat.uvcKeys = ['E', 'fy', 'QInf', 'bUVC', 'DInf', 'aUVC', 'C1', 'g1', 'C2', 'g2'];
  // choices for string fields of the schemas (dialog select boxes)
  Mat.choices = { uvcPreset: ['(own values)'].concat(Object.keys(Mat.uvcPresets)), s4iso: ['tidak', 'ya'], s4ult: ['tidak', 'ya'], rsBuck: ['none', 'DMBuck (Dhakal–Maekawa)', 'GABuck (Gomes–Appleton)'], rsFat: ['tidak', 'ya'] };
  // argument schemas for models whose arguments are passed straight through (order = OpenSees order).
  // s: true marks stress-like values that are entered in MPa for section materials (converted to kN/m²).
  // Sources: OpenSeesPy documentation pages of each material.
  Mat.schema = {
    // f'c and Ec are taken from the material (MPa, positive); 0 in an "auto" field = value from the formula in its label
    Concrete06: [['fc', "f'c (positive)", 30, 1], ['ec0', 'ε0 at peak (positive)', 0.002], ['n6', 'n shape (0 = auto 0.8 + f′c/17, Thorenfeldt/Collins)', 0], ['k6', 'k post-peak (0 = auto: 1 or 0.67 + f′c/62)', 0],
      ['alpha1', 'α1 compressive plastic strain', 0.32], ['ftRatio', "ft / f'c", 0.1], ['ecr', 'εcr at ft (0 = ft/Ec)', 0], ['b6', 'b tension stiffening exponent', 4], ['alpha2', 'α2 tensile plastic strain', 0.08]],
    Concrete07: [['fc', "f'c (positive)", 30, 1], ['ec0', 'εc at peak (0 = auto f′c^¼/1153, Chang–Mander)', 0], ['E', 'Ec', 25743, 1], ['ftRatio', "ft / f'c", 0.1], ['et', 'εt at ft (0 = 2·ft/Ec)', 0],
      ['xp', 'xp (tension straight-line start)', 2], ['xn', 'xn (compression straight-line start)', 2.3], ['r7', 'r descending (0 = auto f′c/5.2 − 1.9)', 0]],
    ConcreteCM: [['fc', "f'c (positive)", 30, 1], ['ec0', "ε'c at peak (0 = auto f′c^¼/1153)", 0], ['E', 'Ec', 25743, 1], ['rc', 'rc Tsai compression (0 = auto f′c/5.2 − 1.9)', 0], ['xcrn', 'xcr− (compression)', 1.035],
      ['ftRatio', "ft / f'c", 0.1], ['et', 'εt at ft (0 = 2·ft/Ec)', 0], ['rt', 'rt Tsai tension', 1.2], ['xcrp', 'xcr+ (10000 = tension stiffening)', 10000], ['gapClose', 'GapClose (0 or 1)', 0]],
    ConcreteD: [['fc', "f'c (positive)", 30, 1], ['ec0', 'εc at peak (positive)', 0.002], ['ftRatio', "ft / f'c", 0.1], ['epst', 'εt at ft (0 = 1.2·ft/Ec; ft/εt must be < Ec)', 0], ['E', 'Ec', 25743, 1],
      ['alphac', 'αc compressive descending', 1.0], ['alphat', 'αt tensile descending', 1.0], ['cesp', 'cesp plastic (0.2–0.3)', 0.25], ['etap', 'ηp plastic (1.0–1.3)', 1.15]],
    Concrete02IS: [['fc', "f'c (positive)", 30, 1], ['E', 'E0 initial stiffness (free, unlike Concrete02)', 25743, 1], ['ec0', "εc0 at f'c", 0.002], ['fcuRatio', "fcu / f'c (residual)", 0.2], ['ecu', 'εcu (crushing)', 0.0035],
      ['lambda', 'λ (unloading ratio)', 0.1], ['ftRatio', "ft / f'c", 0.1], ['EtsRatio', 'Ets / E0 (tension softening)', 0.05]],
    Concrete01WithSITC: [['fc', "f'c (positive)", 30, 1], ['ec0', "εc0 at f'c", 0.002], ['fcuRatio', "fcu / f'c (residual)", 0.2], ['ecu', 'εcu (crushing)', 0.0035], ['endStrainSITC', 'end strain of SITC (crack closure)', 0.01]],
    ASDConcrete1D: [['fc', "f'c (positive)", 30, 1], ['E', 'Ec', 25743, 1], ['ftRatio', "ft / f'c", 0.1], ['lch', 'characteristic length for regularization, mm (0 = off)', 0]],
    FRPConfinedConcrete02: [['fc', "f'c0 unconfined (positive)", 30, 1], ['E', 'Ec', 25743, 1], ['ec0', 'εc0 (≈ 0.002)', 0.002], ['frpMode', 'Input: JacketC (circular FRP jacket) | Ultimate (fcu, εcu) | None', 'JacketC'],
      ['tfrp', 'FRP thickness t (mm)', 1.0], ['Efrp', 'FRP modulus Efrp (MPa)', 230000], ['erup', 'hoop rupture strain εh,rup', 0.009], ['Rcol', 'column radius R (mm)', 250],
      ['fcu', "fcu ultimate (MPa, positive; Ultimate mode)", 50], ['ecu', 'εcu ultimate (Ultimate mode)', 0.015], ['ftRatio', "ft / f'c", 0.1], ['EtsRatio', 'Ets / Ec (tension softening)', 0.05]],
    Concrete04: [['fc', "f'c (positive)", 30, 1], ['ec0', 'εc at peak', 0.002], ['ecu', 'εcu', 0.004], ['E', 'Ec', 25743, 1], ['ftRatio', "ft / f'c", 0.1], ['et', 'εt end of tension softening (≥ ~8 ft/Ec; 0.0002 caused non-convergence)', 0.001], ['beta', 'beta (residual tension)', 0.1]],
    ReinforcingSteel: [['fy', 'fy', 420, 1], ['fu', 'fu', 525, 1], ['E', 'Es', 200000, 1], ['Esh', 'Esh', 4000, 1], ['eps_sh', 'εsh (onset of hardening)', 0.01], ['eps_ult', 'εult', 0.1],
      ['rsBuck', 'Bar buckling', 'none'], ['lsr', 'lsr = s/db slenderness (tie spacing / bar diameter)', 6], ['rsAlpha', 'DMBuck α (1.0 linear hardening, 0.75 elastic-perfectly plastic)', 1.0],
      ['gaBeta', 'GABuck β amplification', 1.0], ['gaR', 'GABuck r reduction (0–1)', 0.0], ['gaGamma', 'GABuck γ buckling constant', 0.5],
      ['rsFat', 'Coffin–Manson fatigue and cyclic strength loss (-CMFatigue)', 'tidak'], ['cmCf', 'Cf (suggested 0.26)', 0.26], ['cmAlpha', 'α (suggested 0.506)', 0.506], ['cmCd', 'Cd (suggested 0.389; 0 = no strength loss)', 0.389]],
    // Steel4 (Zsarnóczay): uniaxialMaterial Steel4 tag fy E0 -kin b_k R0 r1 r2 <-iso b_i rho_i b_l R_i l_yp> <-ult fu R_u> -mem cycNum
    // (OpenSees wiki: recommended R0 = 20, r1 = 0.90, r2 = 0.15; no documented defaults for the -iso and -ult values — enter them)
    Steel4: [['fy', 'fy (tension = compression)', 355, 1], ['b', 'b_k kinematic hardening ratio Ek/E0', 0.01], ['R0', 'R0', 20], ['cR1', 'r1', 0.90], ['cR2', 'r2', 0.15],
      ['s4iso', 'Isotropic hardening (-iso)', 'tidak'], ['s4bi', 'b_i initial isotropic hardening ratio', 0], ['s4rhoi', 'ρ_i intersection of the asymptotes', 0], ['s4bl', 'b_l saturated hardening ratio', 0], ['s4Ri', 'R_i transition', 0], ['s4lyp', 'l_yp yield plateau length (× εy)', 0],
      ['s4ult', 'Ultimate strength limit (-ult)', 'tidak'], ['fu', 'fu', 490, 1], ['s4Ru', 'R_u transition to fu', 0], ['s4mem', 'memory: expected half-cycles (-mem; 0 = off)', 50]],
    // UVCuniaxial (Hartloper, de Castro e Sousa & Lignos 2021): tag E fy QInf b DInf a N C1 γ1 C2 γ2 — true stress–strain
    UVCuniaxial: [['uvcPreset', 'Calibrated steel (fills the values below)', '(own values)'], ['fy', 'fy initial yield stress', 378.83, 1], ['QInf', 'Q∞ isotropic hardening (max increase of fy)', 122.63, 1], ['bUVC', 'b saturation rate of Q∞', 19.74],
      ['DInf', 'D∞ yield-plateau (discontinuous yielding) drop, 0 = off', 143.49, 1], ['aUVC', 'a saturation rate of D∞ (> 0)', 248.14], ['C1', 'C1 kinematic hardening 1', 31638.0, 1], ['g1', 'γ1', 277.32], ['C2', 'C2 kinematic hardening 2', 1548.6, 1], ['g2', 'γ2', 9.04]],
    // SteelFractureDI (Steel02 + ductile fracture index): tag Fy FyC E b R0 cR1 cR2 a1 a2 a3 a4 σcr β σmin FI_lim
    SteelFractureDI: [['fy', 'Fy tension yield', 355, 1], ['fyc', 'FyC compression yield (0 = Fy)', 0, 1], ['b', 'b strain-hardening ratio', 0.01], ['R0', 'R0 (10–20)', 20], ['cR1', 'cR1', 0.925], ['cR2', 'cR2', 0.15],
      ['a1', 'a1 isotropic hardening', 0.08], ['a2', 'a2', 1.0], ['a3', 'a3', 0.08], ['a4', 'a4', 1.0],
      ['sigcr', 'σcr critical stress of the fracture criterion (0 = 2·Fy, ratio of the documentation example — calibrate)', 0, 1], ['betaF', 'β asymmetry of the fracture criterion (0–1)', 0.8],
      ['sigmin', 'σmin stress below which no damage accumulates (0 = Fy/3, ratio of the documentation example)', 0, 1], ['FIlim', 'FI_lim fracture index limit', 1.0]],
    // Hardening (J2 1-D plasticity): tag E σy H_iso H_kin <η>
    Hardening: [['fy', 'σy yield stress', 355, 1], ['Hiso', 'H_iso isotropic hardening modulus', 0, 1], ['Hkin', 'H_kin kinematic hardening modulus (e.g. 0.01·E)', 2000, 1], ['eta', 'η viscosity (0 = rate independent)', 0]],
    // Dodd_Restrepo rebar: tag Fy Fsu ESH ESU Youngs ESHI FSHI <OmegaFac>
    Dodd_Restrepo: [['fy', 'fy', 420, 1], ['fu', 'fsu ultimate strength', 630, 1], ['eps_sh', 'εsh onset of hardening', 0.01], ['eps_ult', 'εsu strain at fsu', 0.1],
      ['eshi', 'εshi point on the hardening curve (0 = (εsu + 5εsh)/6, recommended range [(εsu+5εsh)/6, (εsu+3εsh)/4])', 0], ['fshi', 'fshi stress at εshi (0 = Mander (1984) curve with Esh below)', 0, 1],
      ['Esh', 'Esh hardening slope for the Mander curve estimate', 4000, 1], ['omega', 'Ω roundness of the Bauschinger curve (0.75–1.15)', 1.0]],
    SteelMPF: [['fy', 'fy+', 420, 1], ['fyn', 'fy− (positive)', 420, 1], ['E', 'E0', 200000, 1], ['b', 'b+', 0.01], ['bn', 'b−', 0.01], ['R0', 'R0', 20], ['cR1', 'cR1', 0.925], ['cR2', 'cR2', 0.15]],
    // OpenSees ≥ 3.6: uniaxialMaterial IMKPeakOriented $tag $Ke $dp+ $dpc+ $du+ $Fy+ $FmaxFy+ $FresFy+ $dp− $dpc− $du− $Fy− $FmaxFy− $FresFy− $ΛS $ΛC $ΛA $ΛK $cS $cC $cA $cK $D+ $D− (all positive)
    IMKPeakOriented: [['Ke', 'Ke elastic stiffness', 50000], ['dp_pos', 'θp+ pre-capping plastic rotation', 0.03], ['dpc_pos', 'θpc+ post-capping rotation', 0.1], ['du_pos', 'θu+ ultimate rotation', 0.2],
      ['Fy_pos', 'My+ (positive)', 300], ['FmaxFy_pos', 'Mc/My +', 1.1], ['FresFy_pos', 'Mres/My +', 0.2], ['dp_neg', 'θp−', 0.03], ['dpc_neg', 'θpc−', 0.1], ['du_neg', 'θu−', 0.2],
      ['Fy_neg', 'My− (enter positive)', 300], ['FmaxFy_neg', 'Mc/My −', 1.1], ['FresFy_neg', 'Mres/My −', 0.2], ['Lamda_S', 'ΛS', 1], ['Lamda_C', 'ΛC', 1], ['Lamda_A', 'ΛA', 1], ['Lamda_K', 'ΛK', 1],
      ['c_S', 'cS', 1], ['c_C', 'cC', 1], ['c_A', 'cA', 1], ['c_K', 'cK', 1], ['D_pos', 'D+', 1], ['D_neg', 'D−', 1]],
    ModIMKPeakOriented: [['K0', 'K0 elastic stiffness', 50000], ['as_Plus', 'as+ (hardening)', 0.03], ['as_Neg', 'as−', 0.03], ['My_Plus', 'My+', 300], ['My_Neg', 'My− (negative)', -300],
      ['Lamda_S', 'Λs', 1000], ['Lamda_C', 'Λc', 1000], ['Lamda_A', 'Λa', 1000], ['Lamda_K', 'Λk', 1000], ['c_S', 'cS', 1], ['c_C', 'cC', 1], ['c_A', 'cA', 1], ['c_K', 'cK', 1],
      ['theta_p_Plus', 'θp+', 0.03], ['theta_p_Neg', 'θp−', 0.03], ['theta_pc_Plus', 'θpc+', 0.1], ['theta_pc_Neg', 'θpc−', 0.1], ['Res_Pos', 'residual+', 0.2], ['Res_Neg', 'residual−', 0.2],
      ['theta_u_Plus', 'θu+', 0.2], ['theta_u_Neg', 'θu−', 0.2], ['D_Plus', 'D+', 1], ['D_Neg', 'D−', 1]],
    Pinching4: [['ePf1', 'ePf1', 100], ['ePd1', 'ePd1', 0.005], ['ePf2', 'ePf2', 150], ['ePd2', 'ePd2', 0.02], ['ePf3', 'ePf3', 160], ['ePd3', 'ePd3', 0.04], ['ePf4', 'ePf4', 30], ['ePd4', 'ePd4', 0.08],
      ['eNf1', 'eNf1', -100], ['eNd1', 'eNd1', -0.005], ['eNf2', 'eNf2', -150], ['eNd2', 'eNd2', -0.02], ['eNf3', 'eNf3', -160], ['eNd3', 'eNd3', -0.04], ['eNf4', 'eNf4', -30], ['eNd4', 'eNd4', -0.08],
      ['rDispP', 'rDispP', 0.5], ['rForceP', 'rForceP', 0.25], ['uForceP', 'uForceP', 0.05], ['rDispN', 'rDispN', 0.5], ['rForceN', 'rForceN', 0.25], ['uForceN', 'uForceN', 0.05],
      ['gK1', 'gK1', 1], ['gK2', 'gK2', 0.2], ['gK3', 'gK3', 0.3], ['gK4', 'gK4', 0.2], ['gKLim', 'gKLim', 0.9], ['gD1', 'gD1', 0.5], ['gD2', 'gD2', 0.5], ['gD3', 'gD3', 2], ['gD4', 'gD4', 2], ['gDLim', 'gDLim', 0.5],
      ['gF1', 'gF1', 1], ['gF2', 'gF2', 0], ['gF3', 'gF3', 1], ['gF4', 'gF4', 1], ['gFLim', 'gFLim', 0.9], ['gE', 'gE', 10], ['dmgType', 'damage type (cycle/energy)', 'energy']],
    BoucWen: [['alpha', 'α (post-yield ratio)', 0.05], ['ko', 'k0', 10000], ['n', 'n', 2], ['gamma', 'γ', 0.5], ['beta', 'β', 0.5], ['Ao', 'A0', 1], ['deltaA', 'δA', 0], ['deltaNu', 'δν', 0], ['deltaEta', 'δη', 0]],
    ViscousDamper: [['K_el', 'K elastic (in series)', 100000], ['Cd', 'Cd', 500], ['alphaV', 'velocity exponent α', 0.35]],
    MultiLinear: [['pts', 'Points (ε1 σ1 ε2 σ2 …), space-separated', '0.002 200 0.01 250 0.05 260']],
    MinMax: [['inner', 'Wrapped material (name)', ''], ['minStrain', 'min strain', -0.05], ['maxStrain', 'max strain', 0.05]],
  };
  Mat.preview = new Set(['Elastic', 'ElasticPP', 'Steel01', 'Steel02', 'Concrete01', 'Concrete02', 'ENT']);
  Mat.info = {
    Concrete02: 'Mohd Yassin (Kent-Scott-Park) concrete with tension, linear softening and unloading/reloading λ. The usual choice for RC fibers.',
    Concrete01: 'Kent-Scott-Park concrete without tension, linear unloading (Karsan-Jirsa).',
    Steel02: 'Giuffré-Menegotto-Pinto steel with the Bauschinger effect (R0, cR1, cR2). Standard for rebar.',
    Steel01: 'Bilinear steel with kinematic hardening.',
    Elastic: 'Linier elastis.',
    ElasticPP: 'Elastis-plastis sempurna.',
    Hysteretic: 'Trilinear with pinching and degradation (hinges/springs/non-RC elements). Cyclic preview from OpenSees only (runner).',
    ElasticPPGap: 'Elastic-plastic with a gap: impact/bearings.',
    ENT: 'Elastic, no tension (compression only).',
    Concrete04: 'Popovics concrete with exponential tension. Suits a Mander-confined core.',
    ReinforcingSteel: 'Chang & Mander rebar: yield plateau, strain hardening to fu, Bauschinger effect. Optional bar buckling (Dhakal–Maekawa or Gomes–Appleton, slenderness lsr = s/db) and Coffin–Manson low-cycle fatigue with cyclic strength loss (suggested constants of Brown & Kunnath 2000 for bars with lsr = 6 — calibrate for bars in concrete).',
    Dodd_Restrepo: 'Dodd & Restrepo-Posada (1995) rebar: yield plateau, hardening curve through (εshi, fshi), Bauschinger curve with roundness Ω; works in natural (true) strain.',
    Steel4: 'Steel4 (Zsarnóczay 2013): Menegotto–Pinto kinematic hardening plus optional isotropic hardening (yield plateau, saturation) and an ultimate strength limit. Suited to buckling-restrained braces and cyclic steel fibers.',
    UVCuniaxial: 'Updated Voce–Chaboche (Hartloper, de Castro e Sousa & Lignos 2021): combined isotropic / kinematic hardening calibrated for structural steels under large cyclic strains, with the yield-plateau (discontinuous yielding) drop. Parameters are for TRUE stress–strain; presets from the OpenSees wiki table (values of the tested samples).',
    SteelFractureDI: 'Steel02 with a ductile fracture index (stress-weighted damage): when the index reaches FI_lim the tensile capacity drops to zero. For brace fracture in concentrically braced frames; σcr and σmin need calibration.',
    Hardening: 'Rate-independent 1-D J2 plasticity with linear isotropic and kinematic hardening (optional viscosity η).',
    SteelMPF: 'Menegotto-Pinto (Filippou) with separate tension and compression parameters.',
    IMKPeakOriented: 'Ibarra-Medina-Krawinkler plastic hinge, peak-oriented (current OpenSees version): capping, post-capping, residual and cyclic deterioration (reference energy = Λ·My). All values positive. For beam/column moment hinges (M–θ).',
    Concrete06: 'Thorenfeldt-type compression curve (Popovics family) with plastic strains in compression and tension and a tension-stiffening branch (exponent b).',
    Concrete07: 'Chang & Mander (1994) concrete with a simplified hysteretic rule; explicit tension branch (xp) and compression straight-line descent (xn).',
    ConcreteCM: 'Chang & Mander (1994) concrete with full cyclic rules (Tsai envelope, gap closure) — the concrete of MVLEM / SFI-MVLEM wall studies.',
    ConcreteD: 'Damage-plasticity concrete (Chinese code GB 50010 type envelope): compressive / tensile descending parameters and plastic parameters cesp, ηp.',
    FRPConfinedConcrete02: 'FRP-confined concrete (Teng et al. 2009): JacketC computes the ultimate point from a circular FRP jacket; Ultimate takes fcu, εcu directly; None = unconfined.',
    Concrete02IS: 'Concrete02 with a user-defined initial stiffness E0 (Concrete02 forces E0 = 2f′c/εc0).',
    Concrete01WithSITC: 'Concrete01 with Stuff-In-The-Cracks: crack closure stiffening up to endStrainSITC (useful for walls and bridge piers under cycles).',
    ASDConcrete1D: 'Plastic-damage concrete (ASDEA, Petracca et al.) with an automatic envelope from f′c and ft, optional mesh regularization; very robust (IMPL-EX capable).',
    ModIMKPeakOriented: 'OLD version of the IMK hinge — OpenSees 3.8 says it has been replaced; prefer IMKPeakOriented (kept so old models still run).',
    Pinching4: 'Four-point pinching model with stiffness and strength degradation. Suits joints, masonry and shear.',
    BoucWen: 'Smooth Bouc-Wen hysteresis (isolators, hysteretic dampers).',
    MultiLinear: 'Multilinear backbone (symmetric) with elastic unloading.',
    ViscousDamper: 'Maxwell viscous damper (series spring + dashpot F = Cd·v^α). Rate-dependent, so no quasi-static test.',
    MinMax: 'Wrapper: the inner material fails (force = 0) when the strain leaves [min, max].',
  };

  // Dodd_Restrepo arguments (MPa): εshi defaults to the lower end of the recommended range (εsu + 5εsh)/6; fshi on the
  // Mander (1984) hardening curve f = fsu + (fy − fsu)·((εsu − ε)/(εsu − εsh))^p with p = Esh·(εsu − εsh)/(fsu − fy)
  Mat.doddRestrepo = (m) => {
    const fy = +m.fy, fu = +m.fu || 1.5 * fy, esh = +(m.eps_sh ?? 0.01), esu = +(m.eps_ult ?? 0.1), Esh = +m.Esh || 4000;
    const eshi = +m.eshi || (esu + 5 * esh) / 6, p = Esh * (esu - esh) / Math.max(1e-9, fu - fy);
    const fshi = +m.fshi || fu + (fy - fu) * Math.pow(Math.max(0, (esu - eshi) / (esu - esh)), p);
    return { fu, esh, esu, eshi: +eshi.toPrecision(6), fshi: +fshi.toPrecision(6), omega: +(m.omega ?? 1), p };
  };
  // ---------- OpenSees arguments (units kN, m; section materials are entered in MPa) ----------
  Mat.uniax = (m, conf, opt) => {
    // opt.ecu: crushing strain of the confined core (e.g. from Mander); otherwise max(0.012, 3 εcu) when K > 1
    const EU = (ecu, K_) => (opt && opt.ecu) ? opt.ecu : (K_ > 1 ? Math.max(0.012, 3 * ecu) : ecu);
    const K = conf || 1, raw = m.type === 'Uniaxial', f = raw ? 1 : MPA;
    switch (m.model) {
      case 'Elastic': return { type: 'Elastic', args: [m.E * f] };
      case 'ENT': return { type: 'ENT', args: [m.E * f] };
      case 'ElasticPP': return { type: 'ElasticPP', args: [m.E * f, +m.epsyP || (m.fy / m.E), -(Math.abs(+m.epsyN || +m.epsyP || (m.fy / m.E)))] };
      case 'ElasticPPGap': return { type: 'ElasticPPGap', args: [m.E * f, +m.Fy * (raw ? 1 : MPA), +m.gap] };
      case 'Steel01': return { type: 'Steel01', args: [m.fy * f, m.E * f, m.b ?? 0.01] };
      case 'Steel02': return { type: 'Steel02', args: [m.fy * f, m.E * f, m.b ?? 0.01, m.R0 ?? 18, m.cR1 ?? 0.925, m.cR2 ?? 0.15] };
      case 'Hysteretic': return { type: 'Hysteretic', args: ['s1p', 'e1p', 's2p', 'e2p', 's3p', 'e3p', 's1n', 'e1n', 's2n', 'e2n', 's3n', 'e3n'].map(k => (/^s/.test(k) ? f : 1) * (+m[k] || 0)).concat([+(m.pinchX ?? 1), +(m.pinchY ?? 1), +m.damage1 || 0, +m.damage2 || 0, +m.beta || 0]) };
      // --- concrete models added in 1.5 (signatures from the OpenSeesPy documentation; compression negative) ---
      // confinement factor K (core fibers) scales f'c and the peak strain like for Concrete01/02
      case 'Concrete06': { const fcM = +m.fc, fc = K * fcM * f, ec = (+m.ec0 || 0.002) * (1 + 5 * (K - 1)), n = +m.n6 || (0.8 + fcM / 17), k = +m.k6 || (fcM > 20 ? 0.67 + fcM / 62 : 1);
        const ft = (m.ftRatio ?? 0.1) * fcM * f, ecr = +m.ecr || ft / (m.E * f);
        return { type: 'Concrete06', args: [-fc, -ec, n, k, +(m.alpha1 ?? 0.32), ft, ecr, +(m.b6 ?? 4), +(m.alpha2 ?? 0.08)] }; }
      case 'Concrete07': { const fcM = +m.fc, fc = K * fcM * f, ec = (+m.ec0 || Math.pow(fcM, 0.25) / 1153) * (1 + 5 * (K - 1)), ft = (m.ftRatio ?? 0.1) * fcM * f, Ec = m.E * f;
        return { type: 'Concrete07', args: [-fc, -ec, Ec, ft, +m.et || 2 * ft / Ec, +(m.xp ?? 2), +(m.xn ?? 2.3), +m.r7 || Math.max(1.1, fcM / 5.2 - 1.9)] }; }
      case 'ConcreteCM': { const fcM = +m.fc, fc = K * fcM * f, ec = (+m.ec0 || Math.pow(fcM, 0.25) / 1153) * (1 + 5 * (K - 1)), ft = (m.ftRatio ?? 0.1) * fcM * f, Ec = m.E * f;
        const a = [-fc, -ec, Ec, +m.rc || Math.max(1.1, fcM / 5.2 - 1.9), +(m.xcrn ?? 1.035), ft, +m.et || 2 * ft / Ec, +(m.rt ?? 1.2), +(m.xcrp ?? 10000)];
        return { type: 'ConcreteCM', args: +m.gapClose ? a.concat(['-GapClose', 1]) : a }; }
      case 'ConcreteD': { const fcM = +m.fc, fc = K * fcM * f, ec = (+m.ec0 || 0.002) * (1 + 5 * (K - 1)), ft = (m.ftRatio ?? 0.1) * fcM * f, Ec = m.E * f;
        return { type: 'ConcreteD', args: [-fc, -ec, ft, +m.epst || 1.2 * ft / Ec, Ec, +(m.alphac ?? 1), +(m.alphat ?? 1), +(m.cesp ?? 0.25), +(m.etap ?? 1.15)] }; }
      case 'Concrete02IS': { const fc = K * m.fc * f, ec = (+m.ec0 || 0.002) * (1 + 5 * (K - 1)), eu = EU(+m.ecu || 0.0035, K), E0 = m.E * f, ft = (m.ftRatio ?? 0.1) * m.fc * f;
        return { type: 'Concrete02IS', args: [E0, -fc, -ec, -(m.fcuRatio ?? 0.2) * fc, -eu, +(m.lambda ?? 0.1), ft, (m.EtsRatio ?? 0.05) * E0] }; }
      case 'Concrete01WithSITC': { const fc = K * m.fc * f, ec = (+m.ec0 || 0.002) * (1 + 5 * (K - 1)), eu = EU(+m.ecu || 0.0035, K);
        return { type: 'Concrete01WithSITC', args: [-fc, -ec, -(m.fcuRatio ?? 0.2) * fc, -eu, +(m.endStrainSITC ?? 0.01)] }; }
      case 'ASDConcrete1D': { // plastic-damage (Petracca et al.); envelope generated by OpenSees from fc, ft; lch in mm -> m
        const a = [m.E * f, '-fc', K * m.fc * f, '-ft', (m.ftRatio ?? 0.1) * m.fc * f]; return { type: 'ASDConcrete1D', args: +m.lch ? a.concat(['-autoRegularization', +m.lch / 1000]) : a }; }
      case 'FRPConfinedConcrete02': { // confinement comes from the FRP jacket (K not applied).
        // Its plastic-strain formula uses f'c in MPa (Unit flag 1 = N, mm, MPa), so the material is built in MPa/mm and
        // wrapped in a Multiplier (×1000) to give kN/m² stresses; strains are unchanged.
        const fc = +m.fc, Ec = +m.E, ft = (m.ftRatio ?? 0.1) * fc, Ets = (m.EtsRatio ?? 0.05) * Ec, mode = m.frpMode || 'JacketC';
        const mid = mode === 'JacketC' ? ['-JacketC', +m.tfrp || 1, +m.Efrp || 230000, +(m.erup ?? 0.009), +m.Rcol || 250] : mode === 'Ultimate' ? ['-Ultimate', -(+m.fcu || 50), -Math.abs(+(m.ecu ?? 0.015))] : [];
        const pre = { type: 'FRPConfinedConcrete02', args: [-fc, Ec, -Math.abs(+(m.ec0 ?? 0.002))].concat(mid, [ft, Ets, 1]) };
        return f === 1 ? pre : { type: 'Multiplier', args: [f], pre }; }
      case 'Concrete04': { // confined core (K > 1): fcc = K f'c, εcc = εc0 [1 + 5 (K − 1)] (Mander), εcu ≥ 0.012 like Concrete01/02
        const fc = m.fc * f, ecu = m.ecu || 0.004;
        const a4 = [-K * fc, -(m.ec0 || 0.002) * (1 + 5 * (K - 1)), -EU(ecu, K), m.E * f];
        return { type: 'Concrete04', args: +(m.ftRatio ?? 0.1) > 0 ? a4.concat([(m.ftRatio ?? 0.1) * fc, +(m.et ?? 0.001), +(m.beta ?? 0.1)]) : a4 }; }   // ft = 0 → no-tension form
      case 'ReinforcingSteel': { const a = [m.fy * f, (m.fu || m.fy * 1.25) * f, m.E * f, (m.Esh || m.E * 0.02) * f, +(m.eps_sh ?? 0.01), +(m.eps_ult ?? 0.1)], bk = String(m.rsBuck || 'none');
        if (/^DMBuck/.test(bk)) a.push('-DMBuck', +(m.lsr ?? 6), +(m.rsAlpha ?? 1));
        else if (/^GABuck/.test(bk)) a.push('-GABuck', +(m.lsr ?? 6), +(m.gaBeta ?? 1), +(m.gaR ?? 0), +(m.gaGamma ?? 0.5));
        if (m.rsFat === 'ya') a.push('-CMFatigue', +(m.cmCf ?? 0.26), +(m.cmAlpha ?? 0.506), +(m.cmCd ?? 0.389));
        return { type: 'ReinforcingSteel', args: a }; }
      case 'Steel4': {
        const a = [m.fy * f, m.E * f, '-kin', +(m.b ?? 0.01), +(m.R0 ?? 20), +(m.cR1 ?? 0.9), +(m.cR2 ?? 0.15)];
        if (m.s4iso === 'ya' && +m.s4bi > 0) a.push('-iso', +m.s4bi, +m.s4rhoi, +m.s4bl, +m.s4Ri || 1, +m.s4lyp || 0);
        if (m.s4ult === 'ya' && +m.fu > m.fy && +m.s4Ru > 0) a.push('-ult', m.fu * f, +m.s4Ru);
        a.push('-mem', Math.round(+(m.s4mem ?? 50)));
        return { type: 'Steel4', args: a }; }
      case 'UVCuniaxial': { const g = (k, d) => +(m[k] ?? d);
        return { type: 'UVCuniaxial', args: [m.E * f, m.fy * f, g('QInf', 0) * f, Math.max(1e-6, g('bUVC', 1)), g('DInf', 0) * f, Math.max(1e-6, g('aUVC', 1)), 2, g('C1', 0) * f, g('g1', 1), g('C2', 0) * f, g('g2', 1)] }; }
      case 'SteelFractureDI': { const g = (k, d) => +(m[k] ?? d), fy = +m.fy;
        return { type: 'SteelFractureDI', args: [fy * f, (+m.fyc || fy) * f, m.E * f, g('b', 0.01), g('R0', 20), g('cR1', 0.925), g('cR2', 0.15), g('a1', 0.08), g('a2', 1), g('a3', 0.08), g('a4', 1),
          (+m.sigcr || 2 * fy) * f, g('betaF', 0.8), (+m.sigmin || fy / 3) * f, g('FIlim', 1)] }; }
      case 'Hardening': return { type: 'Hardening', args: [m.E * f, m.fy * f, +(m.Hiso ?? 0) * f, +(m.Hkin ?? 0.01 * m.E) * f].concat(+m.eta ? [+m.eta] : []) };
      case 'Dodd_Restrepo': { const d = Mat.doddRestrepo(m); return { type: 'Dodd_Restrepo', args: [m.fy * f, d.fu * f, d.esh, d.esu, m.E * f, d.eshi, d.fshi * f, d.omega] }; }
      case 'SteelMPF': return { type: 'SteelMPF', args: [m.fy * f, (m.fyn || m.fy) * f, m.E * f, m.b ?? 0.01, m.bn ?? m.b ?? 0.01, m.R0 ?? 20, m.cR1 ?? 0.925, m.cR2 ?? 0.15] };
      case 'IMKPeakOriented': return { type: 'IMKPeakOriented', args: Mat.schema.IMKPeakOriented.map(([k, , d]) => Math.abs(+(m[k] ?? d))) };
      case 'ModIMKPeakOriented': return { type: 'ModIMKPeakOriented', args: Mat.schema.ModIMKPeakOriented.map(([k, , d]) => +(m[k] ?? d)) };
      case 'Pinching4': { const sc = Mat.schema.Pinching4; return { type: 'Pinching4', args: sc.filter(([k]) => k !== 'dmgType').map(([k, , d]) => +(m[k] ?? d)).concat([m.dmgType === 'cycle' ? 'cycle' : 'energy']) }; }
      case 'BoucWen': return { type: 'BoucWen', args: Mat.schema.BoucWen.map(([k, , d]) => +(m[k] ?? d)) };
      case 'ViscousDamper': return { type: 'ViscousDamper', args: [+(m.K_el ?? 1e5), +(m.Cd ?? 500), +(m.alphaV ?? 0.35)], rate: true };
      case 'MultiLinear': { const v = String(m.pts || '0.002 200 0.01 250 0.05 260').trim().split(/[\s,;]+/).filter(Boolean).map(Number).filter(x => isFinite(x)); return { type: 'MultiLinear', args: v.map((x, i) => i % 2 ? x * f : x) }; }
      case 'MinMax': return { type: 'MinMax', args: ['-min', +(m.minStrain ?? -0.05), '-max', +(m.maxStrain ?? 0.05)], inner: m.inner };
      case 'Concrete01': case 'Concrete02': {
        const fc = m.fc * f, ec0 = m.ec0 || 0.002, ecu = m.ecu || 0.0035, ft = (m.ftRatio ?? 0.1) * fc, fcuR = m.fcuRatio ?? 0.2;
        const fcc = K * fc, ecc = ec0 * (1 + 5 * (K - 1)), eu = EU(ecu, K);
        if (m.model === 'Concrete01') return { type: 'Concrete01', args: [-fcc, -ecc, -fcuR * fcc, -eu] };
        const Ets = m.Ets ? m.Ets * f : ft / 0.002;
        return { type: 'Concrete02', args: [-fcc, -ecc, -fcuR * fcc, -eu, m.lambda ?? 0.1, ft, Ets] };
      }
    }
    return { type: 'Elastic', args: [(m.E || 1) * f] };
  };

  // ---------- state-determination ports ----------
  function Elastic(E) { let eps = 0, cE = 0; return { set(e) { eps = e; return { s: E * e, t: E }; }, commit() { cE = eps; }, revert() { eps = cE; }, init: E }; }
  function ENT(E) { let eps = 0; return { set(e) { eps = e; return e < 0 ? { s: E * e, t: E } : { s: 0, t: 0 }; }, commit() {}, revert() {}, init: E }; }
  function ElasticPP(E, eyp, eyn) {
    const fyp = E * eyp, fyn = E * eyn; let ep = 0, Tep = 0;
    return {
      set(e) { const st = E * (e - ep); Tep = ep; if (st > fyp) { Tep = e - fyp / E; return { s: fyp, t: 0 }; } if (st < fyn) { Tep = e - fyn / E; return { s: fyn, t: 0 }; } return { s: st, t: E }; },
      commit() { ep = Tep; }, revert() { Tep = ep; }, init: E,
    };
  }
  function Steel01(fy, E, b) { // bilinear kinematic hardening (Steel01 with default a1..a4)
    const Esh = b * E; let cS = 0, cE = 0, tS = 0, tE = 0;
    return {
      set(e) { let s = cS + E * (e - cE), t = E; const up = Esh * e + fy * (1 - b), lo = Esh * e - fy * (1 - b); if (s > up) { s = up; t = Esh; } else if (s < lo) { s = lo; t = Esh; } tS = s; tE = e; return { s, t }; },
      commit() { cS = tS; cE = tE; }, revert() { tS = cS; tE = cE; }, init: E,
    };
  }
  function Steel02(Fy, E0, b, R0, cR1, cR2) { // Menegotto-Pinto, a1..a4 = 0,1,0,1 (no isotropic shift)
    const a1 = 0, a2 = 1, a3 = 0, a4 = 1, Esh = b * E0, epsy = Fy / E0;
    const C = { kon: 0, epsmax: epsy, epsmin: -epsy, epspl: 0, epss0: 0, sigs0: 0, epsr: 0, sigr: 0, eps: 0, sig: 0, e: E0 };
    let T = Object.assign({}, C);
    return {
      set(eps) {
        T = Object.assign({}, C); T.eps = eps; const deps = eps - C.eps;
        if (T.kon === 0 || T.kon === 3) {
          if (Math.abs(deps) < 10 * Number.EPSILON) { T.e = E0; T.sig = 0; T.kon = 3; return { s: T.sig, t: T.e }; }
          T.epsmax = epsy; T.epsmin = -epsy;
          if (deps < 0) { T.kon = 2; T.epss0 = T.epsmin; T.sigs0 = -Fy; T.epspl = T.epsmin; } else { T.kon = 1; T.epss0 = T.epsmax; T.sigs0 = Fy; T.epspl = T.epsmax; }
        }
        if (T.kon === 2 && deps > 0) {
          T.kon = 1; T.epsr = C.eps; T.sigr = C.sig; if (C.eps < T.epsmin) T.epsmin = C.eps;
          const d1 = (T.epsmax - T.epsmin) / (2 * a4 * epsy), shft = 1 + a3 * Math.pow(d1, 0.8);
          T.epss0 = (Fy * shft - Esh * epsy * shft - T.sigr + E0 * T.epsr) / (E0 - Esh); T.sigs0 = Fy * shft + Esh * (T.epss0 - epsy * shft); T.epspl = T.epsmax;
        } else if (T.kon === 1 && deps < 0) {
          T.kon = 2; T.epsr = C.eps; T.sigr = C.sig; if (C.eps > T.epsmax) T.epsmax = C.eps;
          const d1 = (T.epsmax - T.epsmin) / (2 * a2 * epsy), shft = 1 + a1 * Math.pow(d1, 0.8);
          T.epss0 = (-Fy * shft + Esh * epsy * shft - T.sigr + E0 * T.epsr) / (E0 - Esh); T.sigs0 = -Fy * shft + Esh * (T.epss0 + epsy * shft); T.epspl = T.epsmin;
        }
        const xi = Math.abs((T.epspl - T.epss0) / epsy), R = R0 * (1 - (cR1 * xi) / (cR2 + xi));
        const epsrat = (eps - T.epsr) / (T.epss0 - T.epsr), dum1 = 1 + Math.pow(Math.abs(epsrat), R), dum2 = Math.pow(dum1, 1 / R);
        T.sig = (b * epsrat + (1 - b) * epsrat / dum2) * (T.sigs0 - T.sigr) + T.sigr;
        T.e = (b + (1 - b) / (dum1 * dum2)) * (T.sigs0 - T.sigr) / (T.epss0 - T.epsr);
        return { s: T.sig, t: T.e };
      },
      commit() { Object.assign(C, T); }, revert() { T = Object.assign({}, C); }, init: E0,
    };
  }
  function Concrete01(fpc, epsc0, fpcu, epscu) { // all negative (compression)
    const Ec0 = 2 * fpc / epsc0;
    const C = { min: 0, end: 0, slope: Ec0, strain: 0, stress: 0 }; let T = Object.assign({}, C), Tt = Ec0;
    const envelope = () => { if (T.strain > epsc0) { const eta = T.strain / epsc0; T.stress = fpc * (2 * eta - eta * eta); Tt = Ec0 * (1 - eta); } else if (T.strain > epscu) { Tt = (fpc - fpcu) / (epsc0 - epscu); T.stress = fpc + Tt * (T.strain - epsc0); } else { T.stress = fpcu; Tt = 0; } };
    const unload = () => {
      let ts = T.min; if (ts < epscu) ts = epscu; const eta = ts / epsc0;
      const ratio = eta < 2 ? 0.145 * eta * eta + 0.13 * eta : 0.707 * (eta - 2) + 0.834;
      T.end = ratio * epsc0; const t1 = T.min - T.end, t2 = T.stress / Ec0;
      if (t1 > -Number.EPSILON) T.slope = Ec0; else if (t1 <= t2) { T.end = T.min - t1; T.slope = T.stress / t1; } else { T.end = T.min - t2; T.slope = Ec0; }
    };
    const reload = () => {
      if (T.strain <= T.min) { T.min = T.strain; envelope(); unload(); }
      else if (T.strain <= T.end) { T.stress = T.slope * (T.strain - T.end); Tt = T.slope; }
      else { T.stress = 0; Tt = 0; }
    };
    return {
      set(e) {
        T = Object.assign({}, C); T.strain = e;
        if (Math.abs(e - C.strain) < Number.EPSILON) { T.stress = C.stress; return { s: T.stress, t: T.slope }; }
        if (e > 0) { T.stress = 0; Tt = 0; return { s: 0, t: 0 }; }
        const temp = C.stress + T.slope * (e - C.strain);
        if (e < C.strain) reload();
        else if (temp <= 0) { T.stress = temp; Tt = T.slope; }
        else { T.stress = 0; Tt = 0; }
        return { s: T.stress, t: Tt };
      },
      commit() { Object.assign(C, T); }, revert() { T = Object.assign({}, C); }, init: Ec0,
    };
  }
  function Concrete02(fc, epsc0, fcu, epscu, rat, ft, Ets) { // fc, epsc0, fcu, epscu negative
    const ec0 = fc * 2 / epsc0;
    const C = { ecmin: 0, dept: 0, eps: 0, sig: 0, e: ec0 }; let T = Object.assign({}, C);
    const Tens = (epsc) => { const Ec0 = 2 * fc / epsc0, eps0 = ft / Ec0, epsu = ft * (1 / Ets + 1 / Ec0); if (epsc <= eps0) return [epsc * Ec0, Ec0]; if (epsc <= epsu) return [ft - Ets * (epsc - eps0), -Ets]; return [0, 1e-10]; };
    const Compr = (epsc) => { const Ec0 = 2 * fc / epsc0, r = epsc / epsc0; if (epsc >= epsc0) return [fc * r * (2 - r), Ec0 * (1 - r)]; if (epsc > epscu) return [(fcu - fc) * (epsc - epsc0) / (epscu - epsc0) + fc, (fcu - fc) / (epscu - epsc0)]; return [fcu, 1e-10]; };
    return {
      set(eps) {
        T = Object.assign({}, C); T.eps = eps; const deps = eps - C.eps;
        if (Math.abs(deps) < Number.EPSILON) return { s: T.sig, t: T.e };
        if (eps < T.ecmin) { [T.sig, T.e] = Compr(eps); T.ecmin = eps; }
        else {
          const epsr = (fcu - rat * ec0 * epscu) / (ec0 * (1 - rat)), sigmr = ec0 * epsr;
          const [sigmm] = Compr(T.ecmin);
          const er = (sigmm - sigmr) / (T.ecmin - epsr), ept = T.ecmin - sigmm / er;
          if (eps <= ept) {
            const sigmin = sigmm + er * (eps - T.ecmin), sigmax = 0.5 * er * (eps - ept);
            T.sig = C.sig + ec0 * deps; T.e = ec0;
            if (T.sig <= sigmin) { T.sig = sigmin; T.e = er; }
            if (T.sig >= sigmax) { T.sig = sigmax; T.e = 0.5 * er; }
          } else {
            const epn = ept + T.dept;
            if (eps <= epn) { const [sicn] = Tens(T.dept); T.e = T.dept !== 0 ? sicn / T.dept : ec0; T.sig = T.e * (eps - ept); }
            else { const epstmp = eps - ept; [T.sig, T.e] = Tens(epstmp); T.dept = eps - ept; }
          }
        }
        return { s: T.sig, t: T.e };
      },
      commit() { Object.assign(C, T); }, revert() { T = Object.assign({}, C); }, init: ec0,
    };
  }
  Mat.create = ({ type, args }) => {
    const a = args;
    switch (type) {
      case 'Elastic': return Elastic(a[0]);
      case 'ENT': return ENT(a[0]);
      case 'ElasticPP': return ElasticPP(a[0], a[1], a[2]);
      case 'Steel01': return Steel01(a[0], a[1], a[2]);
      case 'Steel02': return Steel02(a[0], a[1], a[2], a[3], a[4], a[5]);
      case 'Concrete01': return Concrete01(a[0], a[1], a[2], a[3]);
      case 'Concrete02': return Concrete02(a[0], a[1], a[2], a[3], a[4], a[5], a[6]);
    }
    return null;
  };

  // ---------- loading protocols (identical in the Python runner) ----------
  // peaks: for k = 1..n: +A·k/n·pos, −A·k/n·neg ; 'mono' = single ramp ; steps per segment = 40
  Mat.protocol = (mode, A, n, posRatio, negRatio) => {
    const pts = [0], seg = 40, add = (to) => { const fr = pts[pts.length - 1]; for (let s = 1; s <= seg; s++) pts.push(fr + (to - fr) * s / seg); };
    if (mode === 'mono') { add(A * (posRatio >= negRatio ? posRatio : -negRatio)); return pts; }
    for (let k = 1; k <= n; k++) { add(A * k / n * posRatio); add(-A * k / n * negRatio); }
    add(0); return pts;
  };
  Mat.defaultProto = (m) => {
    const isC = m.model === 'Concrete01' || m.model === 'Concrete02' || m.model === 'ENT';
    if (m.type === 'Uniaxial') { const d = m.model === 'Hysteretic' ? Math.abs(+m.e3p || 0.05) : m.model === 'ElasticPP' ? 6 * Math.abs(+m.epsyP || 0.01) : m.model.startsWith('Steel') ? 15 * (m.fy / m.E) : 0.01; return { mode: 'full', A: +d.toPrecision(3), n: 3, pos: isC ? 0.1 : 1, neg: 1 }; }
    if (isC) return { mode: 'full', A: 0.006, n: 3, pos: 0.05, neg: 1 };
    return { mode: 'full', A: 0.03, n: 3, pos: 1, neg: 1 };
  };
  Mat.test = (m, proto, conf) => {
    const def = Mat.uniax(m, conf), mat = Mat.create(def); if (!mat) return null;
    const p = proto || Mat.defaultProto(m), strains = Mat.protocol(p.mode, p.A, p.n, p.pos, p.neg);
    const f = m.type === 'Uniaxial' ? 1 : 1 / MPA, y = [];
    strains.forEach(e => { const r = mat.set(e); mat.commit(); y.push(r.s * f); });
    return { x: strains, y, def };
  };

  // ---------- confinement of RC sections ----------
  // Mander, Priestley & Park (1988): confined strength from the effective lateral confining stress (rectangular hoops or circular spirals).
  // Section units mm / MPa. s.sTie tie spacing, s.legsX / s.legsY number of legs, s.tieMat (default rebarMat), s.esu steel strain at max stress.
  Mat.mander = (s, Mdl) => {
    const mat = OS.matByName(Mdl, s.mat) || {}, rb = OS.matByName(Mdl, s.tieMat || s.rebarMat) || {}, fc = mat.fc || 30, fyh = rb.fy || 420, esu = +(s.esu || 0.09);
    const dt = s.tie || 10, sp = +(s.sTie || 100), Asw = Math.PI * dt * dt / 4, db = s.dia || 19, sc = sp - dt;
    let ke, rx, ry, rcc, fl;
    if (s.shape === 'CircRC') {
      const ds = s.D - 2 * s.cover - dt, rs = 4 * Asw / (ds * sp); rcc = (s.nbars || 8) * Math.PI * db * db / 4 / (Math.PI * ds * ds / 4);
      ke = (1 - sc / (2 * ds)) ** 2 / (1 - rcc); rx = ry = rs / 2; fl = 0.5 * ke * rs * fyh;
    } else {
      const bc = s.b - 2 * s.cover - dt, dc = s.h - 2 * s.cover - dt, nB = Math.max(2, s.nbB | 0), nH = Math.max(2, s.nbH | 0);
      const nx = +(s.legsX || 2), ny = +(s.legsY || 2); // legs parallel to h (crossing b-face) and to b
      rx = nx * Asw / (sp * dc); ry = ny * Asw / (sp * bc);
      const As = (2 * nB + 2 * (nH - 2)) * Math.PI * db * db / 4; rcc = As / (bc * dc);
      const wb = (bc - nB * db) / (nB - 1), wh = (dc - nH * db) / (nH - 1), sw2 = 2 * (nB - 1) * wb * wb + 2 * (nH - 1) * wh * wh;
      ke = (1 - sw2 / (6 * bc * dc)) * (1 - sc / (2 * bc)) * (1 - sc / (2 * dc)) / (1 - rcc);
      fl = ke * (rx + ry) / 2 * fyh; // unequal confinement averaged (Mander's chart otherwise)
    }
    const fcc = fc * (-1.254 + 2.254 * Math.sqrt(1 + 7.94 * fl / fc) - 2 * fl / fc);
    const ecu = 0.004 + 1.4 * (rx + ry) * fyh * esu / fcc;
    return { fc, fcc, K: fcc / fc, ke, rhoS: rx + ry, fl, ecc: (mat.ec0 || 0.002) * (1 + 5 * (fcc / fc - 1)), ecu };
  };
  Mat.confModels = ['Factor K', 'Mander (from ties)', 'ConfinedConcrete01', 'FRP jacket'];
  // Core and cover concrete of an RC fiber section as definitions {type, args, pre?}; used by the analysis and the section preview.
  // ConfinedConcrete01 (Braga, Gigliotti & Laterza 2006) and FRPConfinedConcrete02 (FRP jacket) are built in N, mm, MPa
  // as their documentation requires and scaled to kN/m² with a Multiplier wrapper (strains unchanged).
  Mat.sectionConcrete = (Mdl, s, mat) => {
    const mode = s.confModel || 'Factor K', cover1 = Mat.uniax(mat, 1);
    const scaled = (pre) => ({ type: 'Multiplier', args: [MPA], pre });
    const rb = OS.matByName(Mdl, s.tieMat || s.rebarMat) || { fy: 420, E: 200000 }, rl = OS.matByName(Mdl, s.rebarMat) || rb;
    const md = (s.shape === 'RectRC' || s.shape === 'CircRC') ? Mat.mander(s, Mdl) : null;
    if (mode === 'Mander (from ties)' && md) return { core: Mat.uniax(mat, md.K, { ecu: md.ecu }), cover: cover1, info: md };
    const frp = mode === 'FRP jacket', fc = +mat.fc || 30, Ec = +mat.E || 4700 * Math.sqrt(fc), dt = +s.tie || 10;
    const tj = +(s.frpT ?? 1.0), Ej = +(s.frpE ?? 230000), eju = +(s.frpEu ?? 0.015);
    if (frp && (s.shape === 'CircRC' || s.shape === 'RectRC')) {
      // FRPConfinedConcrete02 (Teng et al. 2009), N-mm-MPa, whole section (cover is under the jacket). Steel-tie confinement is not added.
      const ft = (mat.ftRatio ?? 0.1) * fc, Ets = 0.05 * Ec, ec0 = -Math.abs(+(mat.ec0 || 0.002));
      let mid, info = md;
      if (s.shape === 'CircRC') { mid = ['-JacketC', tj, Ej, (s.frpK ?? 0.6) * eju, s.D / 2];   // hoop rupture strain = k·εju
        info = Object.assign({}, md || {}, { aci: null, flc: 2 * Ej * tj * (s.frpK ?? 0.6) * eju / s.D }); }
      else { // ACI 440.2R-17 §12.1–12.3: rectangular sections, corner radius rc, κε = 0.55, ψf = 0.95, εccu ≤ 0.01
        const b = +s.b, hh = +s.h, rc = +(s.frpRc ?? 25), Ag = b * hh, rg = OS.rebarLayout ? (OS.rebarLayout(s).length * Math.PI * (s.dia || 19) ** 2 / 4) / Ag : 0.01;
        const AeAc = (1 - ((b / hh) * (hh - 2 * rc) ** 2 + (hh / b) * (b - 2 * rc) ** 2) / (3 * Ag) - rg) / (1 - rg);
        const D = Math.hypot(b, hh), efe = 0.55 * eju, fl = 2 * Ej * tj * efe / D, ka = AeAc * (b / hh) ** 2, kb = AeAc * Math.sqrt(hh / b);
        const fcc = fc + 0.95 * 3.3 * ka * fl, eccu = Math.min(0.01, 0.002 * (1.5 + 12 * kb * (fl / fc) * (efe / 0.002) ** 0.45));
        mid = ['-Ultimate', -fcc, -eccu]; info = Object.assign({}, md || {}, { aci: { fl, fcc, eccu, ka, kb, efe }, flc: fl });
      }
      // ACI 440.2R-17 §12.1: the jacket counts as confinement only when fl/f'c >= 0.08 (else no ascending second branch)
      info.flRatio = info.flc / fc;
      if (info.flRatio < 0.08) info.frpWarn = `FRP jacket of section ${s.name}: fl/f′c = ${info.flRatio.toFixed(3)} < 0.08 — ACI 440.2R-17 §12.1 requires at least 0.08 for the jacket to be counted as confinement (thicker or stiffer jacket, or more plies).`;
      const d = scaled({ type: 'FRPConfinedConcrete02', args: [-fc, Ec, ec0].concat(mid, [ft, Ets, 1]) });
      return { core: d, cover: d, info };
    }
    if (mode === 'ConfinedConcrete01' && (s.shape === 'RectRC' || s.shape === 'CircRC')) {
      const circ = s.shape === 'CircRC', L1 = circ ? s.D - 2 * s.cover - dt : s.b - 2 * s.cover - dt, L2 = circ ? 0 : s.h - 2 * s.cover - dt;
      const sq = !circ && Math.abs(L1 - L2) < 1e-6, secType = s.cc01Type && s.cc01Type !== 'auto' ? s.cc01Type : (circ ? 'C' : sq ? 'S1' : 'R');
      const dims = secType === 'R' ? [L1, L2] : [L1];
      const epscu = md ? Math.max(0.004, md.ecu) : 0.02;
      const a = [secType, -fc, Ec, '-epscu', -epscu, '-varub'].concat(dims, [dt, +(s.sTie || 100), rb.fy || 420, rb.E || 200000, +(s.haRatio ?? 0.0), +(s.muHoop ?? 1000), +s.dia || 19]);
      a.push('-stRatio', 0.85); // ultimate strain: Mander εcu of the ties
      const d = scaled({ type: 'ConfinedConcrete01', args: a });
      return { core: d, cover: cover1, info: md };
    }
    return { core: Mat.uniax(mat, s.confK || 1), cover: cover1, info: md };
  };

  // ---------- fiber section (same discretisation as the analysis model) ----------
  Mat.fibers = (M, s) => {
    const mm = 1e-3, out = [], get = (n) => M.materials.find(x => x.name === n) || OS.defaultMaterials()[0];
    const mat = get(s.mat), K = s.confK || 1, SC = Mat.sectionConcrete(M, s, mat);
    const rect = (def, ny, nz, y1, z1, y2, z2) => { const dy = (y2 - y1) / ny, dz = (z2 - z1) / nz; for (let i = 0; i < ny; i++) for (let j = 0; j < nz; j++) out.push({ y: y1 + (i + 0.5) * dy, z: z1 + (j + 0.5) * dz, A: dy * dz, def }); };
    const circ = (def, nc, nr, ri, ro) => { for (let r = 0; r < nr; r++) { const r1 = ri + (ro - ri) * r / nr, r2 = ri + (ro - ri) * (r + 1) / nr, rm = (r1 + r2) / 2; for (let c = 0; c < nc; c++) { const t = 2 * Math.PI * (c + 0.5) / nc; out.push({ y: rm * Math.cos(t), z: rm * Math.sin(t), A: Math.PI * (r2 * r2 - r1 * r1) / nc, def }); } } };
    if (s.shape === 'PolyRC') { const core = SC.core, cov = SC.cover; OS.polyFibers(s).forEach(f => out.push({ y: f.y, z: f.z, A: f.A, def: f.core ? core : cov })); }
    else if (s.shape === 'RectRC') {
      const h = s.h * mm, b = s.b * mm, c = s.cover * mm, core = SC.core, cov = SC.cover;
      const ny = Math.max(6, Math.round(s.h / 40)), nz = Math.max(4, Math.round(s.b / 60));
      rect(core, ny, nz, -h / 2 + c, -b / 2 + c, h / 2 - c, b / 2 - c);
      rect(cov, 2, nz, h / 2 - c, -b / 2, h / 2, b / 2); rect(cov, 2, nz, -h / 2, -b / 2, -h / 2 + c, b / 2);
      rect(cov, ny, 2, -h / 2 + c, -b / 2, h / 2 - c, -b / 2 + c); rect(cov, ny, 2, -h / 2 + c, b / 2 - c, h / 2 - c, b / 2);
    } else if (s.shape === 'CircRC') {
      const R = s.D * mm / 2, c = s.cover * mm; circ(SC.core, 16, 6, 0, R - c); circ(SC.cover, 16, 2, R - c, R);
    } else {
      const st = Mat.uniax(mat, 1);
      if (s.shape === 'ISteel') { const d = s.d * mm, bf = s.bf * mm, tf = s.tf * mm, tw = s.tw * mm; rect(st, 2, 8, d / 2 - tf, -bf / 2, d / 2, bf / 2); rect(st, 2, 8, -d / 2, -bf / 2, -d / 2 + tf, bf / 2); rect(st, 10, 1, -d / 2 + tf, -tw / 2, d / 2 - tf, tw / 2); }
      else if (s.shape === 'Box') { const d = s.d * mm, b = s.b * mm, t = s.t * mm; rect(st, 2, 8, d / 2 - t, -b / 2, d / 2, b / 2); rect(st, 2, 8, -d / 2, -b / 2, -d / 2 + t, b / 2); rect(st, 8, 1, -d / 2 + t, -b / 2, d / 2 - t, -b / 2 + t); rect(st, 8, 1, -d / 2 + t, b / 2 - t, d / 2 - t, b / 2); }
      else if (s.shape === 'Pipe') { const ro = s.D * mm / 2; circ(st, 24, 2, ro - s.t * mm, ro); }
      else if (s.shape === 'Rect') { const h = s.h * mm, b = s.b * mm; rect(st, 12, 6, -h / 2, -b / 2, h / 2, b / 2); }
      else if (s.shape === 'Circ') circ(st, 16, 6, 0, s.D * mm / 2);
    }
    if (s.shape === 'RectRC' || s.shape === 'CircRC' || s.shape === 'PolyRC') { const rb = Mat.uniax(get(s.rebarMat), 1); OS.rebarBars(s).forEach(([y, z, Ab]) => out.push({ y: y * mm, z: z * mm, A: Ab * mm * mm, def: rb, bar: true })); }
    return out;
  };
  // cyclic moment–curvature at constant axial load P (kN, compression negative); axis 'z' strong (M3), 'y' weak (M2)
  Mat.momentCurvature = (M, s, P, axis, phiMax, mode, n) => {
    const fib = Mat.fibers(M, s); if (!fib.length) return null;
    const objs = fib.map(f => Mat.create(f.def)); if (objs.some(o => !o)) return { error: 'This material has no JS preview yet (check it through OpenSees).' };
    const coord = (f) => axis === 'y' ? -f.z : f.y; // strain = eps0 - coord * phi
    const EA = fib.reduce((a, f, i) => a + objs[i].init * f.A, 0);
    let eps0 = P / (EA || 1); const phis = Mat.protocol(mode, phiMax, n, 1, 1), M_ = [], X = [], E0 = [];
    for (const phi of phis) {
      let ok = false; const tol = 1e-6 * Math.max(1, Math.abs(P), EA * 1e-6);
      const Nof = (e0) => { let N = 0, K = 0; fib.forEach((f, i) => { const r = objs[i].set(e0 - coord(f) * phi); N += r.s * f.A; K += r.t * f.A; }); return [N - P, K]; };
      for (let it = 0; it < 40; it++) {
        const [R, K] = Nof(eps0); if (Math.abs(R) < tol) { ok = true; break; }
        const step = R / (Math.abs(K) > 1e-9 ? K : EA * 1e-3); eps0 -= Math.max(-0.01, Math.min(0.01, step));
      }
      if (!ok) { // robust fallback: bisection on the axial strain (softening branches)
        let lo = -0.08, hi = 0.08, flo = Nof(lo)[0], fhi = Nof(hi)[0];
        if (flo * fhi <= 0) { for (let it = 0; it < 90; it++) { const mid = (lo + hi) / 2, fm = Nof(mid)[0]; if (Math.abs(fm) < tol) { lo = hi = mid; break; } if (flo * fm <= 0) { hi = mid; fhi = fm; } else { lo = mid; flo = fm; } } eps0 = (lo + hi) / 2; ok = Math.abs(Nof(eps0)[0]) < tol * 100; }
      }
      let Mz = 0; fib.forEach((f, i) => { const r = objs[i].set(eps0 - coord(f) * phi); Mz -= r.s * f.A * coord(f); objs[i].commit(); });
      X.push(phi); M_.push(Mz); E0.push(eps0); if (!ok) break;
    }
    return { x: X, y: M_, eps0: E0, fibers: fib.length };
  };
  // nominal P–M interaction (εcu = 0.003 at the extreme compression fibre, material envelopes)
  Mat.interaction = (M, s, axis) => {
    const fib = Mat.fibers(M, s); if (!fib.length) return null;
    const coord = (f) => axis === 'y' ? -f.z : f.y, cmax = Math.max(...fib.map(coord)), cmin = Math.min(...fib.map(coord)), H = cmax - cmin;
    const mono = (def, e) => { const m = Mat.create(def); if (!m) return 0; const n = 16; let r = { s: 0 }; for (let k = 1; k <= n; k++) { r = m.set(e * k / n); m.commit(); } return r.s; };
    const pts = [];
    [1, -1].forEach(sg => {
      for (let k = 0; k <= 50; k++) {
        const c = H * Math.pow(10, -1.3 + 2.6 * k / 50), top = sg > 0 ? cmax : cmin;
        let N = 0, Mz = 0;
        fib.forEach(f => { const d = sg > 0 ? top - coord(f) : coord(f) - top; const e = -0.003 + d * 0.003 / c; const st = mono(f.def, e); N += st * f.A; Mz -= st * f.A * coord(f); });
        pts.push([Mz, N]);
      }
    });
    // one closed loop: + branch (tension → compression), then − branch back (compression → tension)
    const n1 = pts.slice(0, 51), n2 = pts.slice(51).reverse();
    return n1.concat(n2, [n1[0]]);
  };

  // backbone (envelope) of models without a JS cyclic port; drawn dashed in the dialog so the user sees the shape before running OpenSees
  Mat.backbone = (m) => {
    if (m.type === 'Concrete') return Mat.concreteEnvelope(m);
    const g = (k, d) => +(m[k] ?? (Mat.schema[m.model] || []).find(x => x[0] === k)?.[2] ?? d);
    if (m.model === 'IMKPeakOriented') { // backbone: elastic Ke → yield My → cap Mc at θy+θp → residual after θpc → zero at θu
      const side = (sg, sfx) => { const Ke = g('Ke'), My = g('Fy_' + sfx), Mc = My * g('FmaxFy_' + sfx), ty = My / Ke, tc = ty + g('dp_' + sfx), Mr = My * g('FresFy_' + sfx), tr = tc + g('dpc_' + sfx) * (1 - Mr / Mc), tu = Math.max(g('du_' + sfx), tr);
        return [[0, 0], [ty, My], [tc, Mc], [tr, Mr], [tu, Mr], [tu * 1.0001, 0]].map(([x, y]) => [sg * x, sg * y]); };
      const p = side(1, 'pos'), n = side(-1, 'neg');
      return { x: n.reverse().map(q => q[0]).concat(p.slice(1).map(q => q[0])), y: n.map(q => q[1]).concat(p.slice(1).map(q => q[1])) };
    }
    if (m.model === 'ModIMKPeakOriented') {
      const side = (sg, My, as, tp, tpc, res, tu) => { const K0 = g('K0'), ty = My / K0, Mc = My + as * K0 * tp, tc = ty + tp, tr = tc + tpc * (1 - res * My / Mc);
        return [[0, 0], [ty, My], [tc, Mc], [tr, res * My], [Math.max(tu, tr), res * My], [Math.max(tu, tr) * 1.0001, 0]].map(([x, y]) => [sg * x, sg * y]); };
      const p = side(1, g('My_Plus'), g('as_Plus'), g('theta_p_Plus'), g('theta_pc_Plus'), g('Res_Pos'), g('theta_u_Plus'));
      const n = side(-1, Math.abs(g('My_Neg')), g('as_Neg'), g('theta_p_Neg'), g('theta_pc_Neg'), g('Res_Neg'), g('theta_u_Neg'));
      return { x: n.reverse().map(q => q[0]).concat(p.slice(1).map(q => q[0])), y: n.map(q => q[1]).concat(p.slice(1).map(q => q[1])) };
    }
    if (m.model === 'Pinching4') {
      const P = [1, 2, 3, 4].map(i => [g('ePd' + i), g('ePf' + i)]), N = [4, 3, 2, 1].map(i => [g('eNd' + i), g('eNf' + i)]);
      const pts = N.concat([[0, 0]], P); return { x: pts.map(q => q[0]), y: pts.map(q => q[1]) };
    }
    if (m.model === 'MultiLinear') { const d = Mat.uniax(m); const v = d.args, f = m.type === 'Uniaxial' ? 1 : 1000, pts = [[0, 0]];
      for (let i = 0; i + 1 < v.length; i += 2) pts.push([v[i], v[i + 1] / f]); const neg = pts.slice(1).map(([x, y]) => [-x, -y]).reverse(); const all = neg.concat(pts); return { x: all.map(q => q[0]), y: all.map(q => q[1]) }; }
    return null;
  };

  // ---------- concrete compression envelopes (MPa, compression negative) for the material preview ----------
  // From the OpenSees arguments the app generates; formulas of the cited models (monotonic envelope only).
  Mat.concreteEnvelope = (m) => {
    if (m.type !== 'Concrete') return null;
    const d = Mat.uniax(m, 1), a = (d.pre ? d.pre.args : d.args), sc = d.pre ? 1 : 1 / MPA, n_ = 120, out = [];
    const fc = +m.fc, Ec = +m.E || 4700 * Math.sqrt(fc), ft = (m.ftRatio ?? 0.1) * fc;
    let f;                                  // f(e) for e ≥ 0 = compressive strain magnitude → stress magnitude (MPa)
    let emax = 0.01;
    const kp = (ec, fcu, eu) => e => e <= ec ? fc * (2 * e / ec - (e / ec) ** 2) : e <= eu ? fc - (fc - fcu) * (e - ec) / (eu - ec) : fcu; // Kent–Park / Hognestad
    switch (d.pre ? d.pre.type : d.type) {
      case 'Concrete01': case 'Concrete02': case 'Concrete01WithSITC': { const ec = -a[1], fcu = -a[2] * sc, eu = -a[3]; f = kp(ec, fcu, eu); emax = Math.max(0.01, 2 * eu); break; }
      case 'Concrete02IS': { const ec = -a[2], fcu = -a[3] * sc, eu = -a[4]; f = kp(ec, fcu, eu); emax = Math.max(0.01, 2 * eu); break; }
      case 'Concrete04': { const ec = -a[1], eu = -a[2], n = Ec / (Ec - fc / ec); f = e => e > eu ? 0 : fc * (e / ec) * n / (n - 1 + (e / ec) ** n); emax = 2 * eu; break; } // Popovics (Mander)
      case 'Concrete06': { const ec = -a[1], n = a[2], k = a[3]; f = e => { const x = e / ec; return fc * n * x / (n - 1 + x ** (x > 1 ? n * k : n)); }; break; } // Thorenfeldt
      case 'Concrete07': case 'ConcreteCM': { // Tsai (Chang & Mander 1994), straight line after xcr−
        const ec = -a[1], r = d.type === 'Concrete07' ? a[7] : a[3], xcr = d.type === 'Concrete07' ? a[6] : a[4], nn = Ec * ec / fc;
        const y = x => nn * x / (1 + (nn - r / (r - 1)) * x + x ** r / (r - 1)), yc = y(xcr), dy = (y(xcr + 1e-4) - yc) / 1e-4;
        f = e => { const x = e / ec; return fc * (x <= xcr ? y(x) : Math.max(0, yc + dy * (x - xcr))); }; break; }
      case 'ConcreteD': { // GB 50010-2010 Annex C
        const ec = -a[1], ac = a[5], rho = fc / (Ec * ec), n = Ec * ec / (Ec * ec - fc);
        f = e => { const x = e / ec, dc = x <= 1 ? 1 - rho * n / (n - 1 + x ** n) : 1 - rho / (ac * (x - 1) ** 2 + x); return (1 - dc) * Ec * e; }; break; }
      case 'FRPConfinedConcrete02': { // Teng et al. (2009) / Lam & Teng: parabola + straight line to (εcu, fcu)
        const i = a.indexOf('-Ultimate'), ec0 = Math.abs(a[2]);
        if (i > 0) { const fcu = -a[i + 1], ecu = -a[i + 2], E2 = (fcu - fc) / ecu, et = 2 * fc / (Ec - E2);
          f = e => e <= et ? Ec * e - (Ec - E2) ** 2 / (4 * fc) * e * e : e <= ecu ? fc + E2 * e : 0; emax = 1.3 * ecu; }
        else if (a.indexOf('-JacketC') < 0) f = e => e <= ec0 ? fc * (2 * e / ec0 - (e / ec0) ** 2) : fc;
        else return null; // JacketC: ultimate point computed inside OpenSees
        break; }
      default: return null;
    }
    for (let i = n_; i >= 1; i--) { const e = emax * i / n_; out.push([-e, -f(e)]); }
    out.push([0, 0]); const ecr = ft / Ec; out.push([ecr, ft], [6 * ecr, 0], [10 * ecr, 0]);
    return { x: out.map(q => q[0]), y: out.map(q => q[1]) };
  };

  // ---------- parameter calculator: fills every argument of the chosen model from a few inputs ----------
  // o: { fc, EcRule, ftRule, ec0Rule, ecuRule, wc } (concrete) or { grade, fy, fu, Es } (rebar / steel). Returns { set: {...}, notes: [...] }.
  Mat.EcRules = ['SNI 2847 / ACI 318: 4700√f′c', 'ACI 318 with unit weight: 0.043·wc^1.5·√f′c', 'fib MC2010: 21500·((f′c+8)/10)^(1/3)'];
  Mat.ftRules = ['Direct tension 0.33√f′c', 'Modulus of rupture 0.62√f′c (SNI 2847)', 'fib MC2010: 0.30·f′c^(2/3)'];
  Mat.ec0Rules = ['0.002', 'Chang & Mander: f′c^¼ / 1153', 'Eurocode 2: εc1 = 0.7·(f′c+8)^0.31 ‰ ≤ 2.8 ‰'];
  Mat.rebarGrades = { 'BJTS 280': [280, 350], 'BJTS 420A': [420, 525], 'BJTS 420B': [420, 525], 'BJTS 520': [520, 650], 'ASTM A615 Gr60': [414, 621], 'ASTM A706 Gr60': [414, 552], 'BJ 41 (structural steel)': [250, 410], 'Custom': null };
  Mat.calc = (m, o) => {
    const notes = [], set = {};
    if (m.type === 'Concrete') {
      const fc = +o.fc || +m.fc || 30, er = o.EcRule || Mat.EcRules[0], tr = o.ftRule || Mat.ftRules[0], zr = o.ec0Rule || Mat.ec0Rules[1];
      const Ec = er === Mat.EcRules[1] ? 0.043 * Math.pow(+o.wc || 2400, 1.5) * Math.sqrt(fc) : er === Mat.EcRules[2] ? 21500 * Math.cbrt((fc + 8) / 10) : 4700 * Math.sqrt(fc);
      const ft = tr === Mat.ftRules[1] ? 0.62 * Math.sqrt(fc) : tr === Mat.ftRules[2] ? 0.30 * Math.pow(fc, 2 / 3) : 0.33 * Math.sqrt(fc);
      const ec0 = zr === Mat.ec0Rules[0] ? 0.002 : zr === Mat.ec0Rules[2] ? Math.min(0.0028, 0.0007 * Math.pow(fc + 8, 0.31)) : Math.pow(fc, 0.25) / 1153;
      const ecu = +o.ecu || 0.0035, r = Math.max(1.1, fc / 5.2 - 1.9);
      Object.assign(set, { fc, E: Math.round(Ec), ftRatio: +(ft / fc).toFixed(4), ec0: +ec0.toFixed(5), ecu, nu: 0.2, gamma: 24 });
      notes.push(`Ec = ${Math.round(Ec)} MPa (${er})`, `ft = ${ft.toFixed(2)} MPa (${tr})`, `εc0 = ${ec0.toFixed(5)} (${zr})`, `εcu = ${ecu} (unconfined crushing / cover spalling)`);
      switch (m.model) {
        case 'Concrete01': case 'Concrete02': case 'Concrete02IS': case 'Concrete01WithSITC':
          Object.assign(set, { fcuRatio: 0.2, lambda: 0.1, EtsRatio: 0.05 }); notes.push('fcu = 0.2 f′c at εcu; λ = 0.1; Ets = 0.05 E0 (Concrete02IS) — usual values (Yassin 1994)'); break;
        case 'Concrete04': { const et = Math.max(0.001, 8 * ft / Ec); Object.assign(set, { et: +et.toFixed(5), beta: 0.1 }); notes.push(`εt = max(0.001, 8 ft/Ec) = ${et.toFixed(5)}, β = 0.1 — a short tension branch (εt ≈ 2 ft/Ec) made a confined fiber column diverge at 0.3 % drift in the CI test`); break; }
        case 'Concrete06': { const n = 0.8 + fc / 17, k = fc > 20 ? 0.67 + fc / 62 : 1; Object.assign(set, { n6: +n.toFixed(3), k6: +k.toFixed(3), alpha1: 0.32, ecr: +(ft / Ec).toFixed(6), b6: 4, alpha2: 0.08 });
          notes.push(`n = 0.8 + f′c/17 = ${n.toFixed(2)}, k = 0.67 + f′c/62 = ${k.toFixed(2)} (Collins & Mitchell); α1 = 0.32, b = 4, α2 = 0.08 (OpenSees example)`); break; }
        case 'Concrete07': Object.assign(set, { et: +(2 * ft / Ec).toFixed(6), xp: 2, xn: 2.3, r7: +r.toFixed(3) }); notes.push(`r = f′c/5.2 − 1.9 = ${r.toFixed(2)} (Chang & Mander); xn = 2.3, xp = 2`); break;
        case 'ConcreteCM': Object.assign(set, { rc: +r.toFixed(3), xcrn: 1.035, et: +(2 * ft / Ec).toFixed(6), rt: 1.2, xcrp: 10000, gapClose: 0 }); notes.push(`rc = ${r.toFixed(2)}, xcr− = 1.035, rt = 1.2, xcr+ = 10000 (tension stiffening) — Kolozvari et al. 2015`); break;
        case 'ConcreteD': Object.assign(set, { epst: +(1.2 * ft / Ec).toFixed(6), alphac: +(0.157 * Math.pow(fc, 0.785) - 0.905).toFixed(3), alphat: +(0.312 * Math.pow(ft, 2)).toFixed(3), cesp: 0.25, etap: 1.15 });
          notes.push('αc = 0.157 f′c^0.785 − 0.905, αt = 0.312 ft² (GB 50010-2010 Annex C); εt = 1.2 ft/Ec'); break;
        case 'ASDConcrete1D': Object.assign(set, { lch: 0 }); notes.push('Envelope generated by OpenSees from E, f′c, ft'); break;
        case 'FRPConfinedConcrete02': Object.assign(set, { ec0: 0.002, EtsRatio: 0.05 }); notes.push('Teng et al. (2009): εc0 = 0.002, Ets = 0.05 Ec; jacket data in the FRP fields'); break;
      }
      if (!['Concrete06', 'Concrete07', 'ConcreteCM'].includes(m.model)) delete set.n6;
    } else if (m.type === 'Rebar' || m.type === 'Steel') {
      const g = Mat.rebarGrades[o.grade], fy = g ? g[0] : (+o.fy || +m.fy || 420), fu = g ? g[1] : (+o.fu || 1.25 * fy), Es = +o.Es || 200000;
      const esh = 0.01, eult = fy <= 300 ? 0.12 : 0.09, Esh = (fu - fy) / (eult - esh) * 0.5; // secant hardening ×0.5 (Mander-type curve is curved)
      const b = +((fu - fy) / ((eult - fy / Es) * Es)).toFixed(4);
      Object.assign(set, { fy, fu, E: Es, b, R0: 20, cR1: 0.925, cR2: 0.15, Esh: Math.round(Esh), eps_sh: esh, eps_ult: eult, fyn: fy, bn: b, gamma: 78.5, nu: 0.3 });
      notes.push(`${o.grade || 'Custom'}: fy = ${fy}, fu = ${fu} MPa; Es = ${Es} MPa`, `b = (fu − fy)/((εu − εy)·Es) = ${b} (strain hardening ratio, Steel01/02/MPF)`, 'R0 = 20, cR1 = 0.925, cR2 = 0.15 (Menegotto–Pinto, Filippou et al. 1983)', `ReinforcingSteel: εsh = ${esh}, εult = ${eult}, Esh = ${Math.round(Esh)} MPa`);
    } else if (m.type === 'Uniaxial') {
      // backbone: from an RC frame section (moment–curvature + Haselton & Deierlein 2008) or entered directly
      let My, ty, McMy, thp, thpc, thu, res = +(o.res ?? 0.2), lam = 1, src;
      const Mdl = o._Mdl, secObj = Mdl && (Mdl.frameSections || []).find(x => x.name === o.sec);
      if (o.src === 'RC frame section (Haselton & Deierlein)' && secObj && OS.SecTools && OS.SecTools.imk) {
        const r = OS.SecTools.imk(Mdl, secObj, { nu: +o.nu, sTie: +o.sTie, legsX: +o.legsX, L: +o.L, n: +o.n, thu: +o.thu, axis: o.axis || 'z' });
        if (r.error) return { set: {}, notes: ['Section analysis failed: ' + r.error] };
        My = r.mat.Fy_pos; ty = My / r.mat.Ke; McMy = r.mat.FmaxFy_pos; thp = r.mat.dp_pos; thpc = r.mat.dpc_pos; thu = r.mat.du_pos; lam = r.mat.Lamda_S;
        src = `${o.sec}: M–φ bilinear My = ${My.toFixed(1)} kNm; Haselton & Deierlein (2008): θp = ${thp.toFixed(4)}, θpc = ${thpc.toFixed(4)}, Mc/My = ${McMy.toFixed(3)}, EIeff/EIg = ${r.hz.EIr.toFixed(3)}; spring Ke = (n+1)·6EI/L = ${r.mat.Ke.toFixed(0)} kNm/rad (n = ${o.n}, Ibarra & Krawinkler 2005)`;
      } else {
        My = +o.Fy || 300; ty = +o.dy || 0.005; McMy = +o.McMy || 1.15; thp = +o.thp || 0.03; thpc = +o.thpc || 0.1; thu = +o.thu || 0.2; lam = +o.lam || 1;
        src = `Direct input: Fy = ${My}, dy = ${ty}, Fc/Fy = ${McMy}, θp = ${thp}, θpc = ${thpc}, θu = ${thu}, residual = ${res}·Fy`;
      }
      const K = My / ty, Mc = McMy * My, d2 = ty + thp, d3 = d2 + thpc; if (!['ViscousDamper', 'ElasticPPGap', 'ENT', 'MinMax', 'Elastic'].includes(m.model)) notes.push(src);
      switch (m.model) {
        case 'IMKPeakOriented': ['pos', 'neg'].forEach(sd => Object.assign(set, { ['dp_' + sd]: thp, ['dpc_' + sd]: thpc, ['du_' + sd]: thu, ['Fy_' + sd]: My, ['FmaxFy_' + sd]: McMy, ['FresFy_' + sd]: res, ['D_' + sd]: 1 }));
          Object.assign(set, { Ke: K, E: K, Lamda_S: lam, Lamda_C: lam, Lamda_A: lam, Lamda_K: lam, c_S: 1, c_C: 1, c_A: 1, c_K: 1 }); notes.push('IMKPeakOriented: all values positive; Λ = λ·θy (cyclic deterioration, Haselton λ), c = 1, D = 1'); break;
        case 'ModIMKPeakOriented': { const as = (Mc - My) / (thp * K); Object.assign(set, { K0: K, E: K, as_Plus: as, as_Neg: as, My_Plus: My, My_Neg: -My, Lamda_S: lam, Lamda_C: lam, Lamda_A: lam, Lamda_K: lam, c_S: 1, c_C: 1, c_A: 1, c_K: 1,
          theta_p_Plus: thp, theta_p_Neg: thp, theta_pc_Plus: thpc, theta_pc_Neg: thpc, Res_Pos: res, Res_Neg: res, theta_u_Plus: thu, theta_u_Neg: thu, D_Plus: 1, D_Neg: 1 });
          notes.push(`ModIMKPeakOriented (old format): as = (Mc − My)/(θp·K0) = ${as.toFixed(4)}; prefer IMKPeakOriented in OpenSees ≥ 3.6`); break; }
        case 'Hysteretic': Object.assign(set, { s1p: My, e1p: ty, s2p: Mc, e2p: d2, s3p: res * My, e3p: d3, s1n: -My, e1n: -ty, s2n: -Mc, e2n: -d2, s3n: -res * My, e3n: -d3, pinchX: 0.8, pinchY: 0.2, damage1: 0, damage2: 0, beta: 0 });
          notes.push('Hysteretic trilinear: (θy, My) → (θy+θp, Mc) → (θy+θp+θpc, residual); pinchX 0.8, pinchY 0.2 (flexure-dominated RC), no damage, β = 0'); break;
        case 'Pinching4': { const p = [[ty, My], [d2, Mc], [d2 + 0.5 * thpc, (Mc + res * My) / 2], [d3, res * My]];
          p.forEach(([d, f], i) => Object.assign(set, { ['ePd' + (i + 1)]: d, ['ePf' + (i + 1)]: f, ['eNd' + (i + 1)]: -d, ['eNf' + (i + 1)]: -f }));
          Object.assign(set, { rDispP: 0.5, rForceP: 0.25, uForceP: 0.05, rDispN: 0.5, rForceN: 0.25, uForceN: 0.05, gK1: 0, gK2: 0, gK3: 0, gK4: 0, gKLim: 0, gD1: 0, gD2: 0, gD3: 0, gD4: 0, gDLim: 0, gF1: 0, gF2: 0, gF3: 0, gF4: 0, gFLim: 0, gE: 10, dmgType: 'energy' });
          notes.push('Pinching4: 4-point envelope from the same backbone; rDisp 0.5, rForce 0.25, uForce 0.05 (typical RC values, Lowes & Altoontash 2003); damage switched off — calibrate gK/gD/gF to tests'); break; }
        case 'BoucWen': { const alpha = Math.max(0, (Mc - My) / thp / K), nn = 2; const gb = 0.5 / Math.pow(ty, nn); Object.assign(set, { alpha: +alpha.toFixed(4), ko: K, n: nn, gamma: +gb.toPrecision(6), beta: +gb.toPrecision(6), Ao: 1, deltaA: 0, deltaNu: 0, deltaEta: 0 });
          notes.push(`BoucWen: k0 = Fy/dy, α = post-yield / initial stiffness = ${alpha.toFixed(4)}, n = 2, A0 = 1 and γ = β = 0.5/dy^n, so the hysteretic variable saturates at z = (A0/(β+γ))^(1/n) = dy and the force at ≈ Fy (checked in OpenSees)`); break; }
        case 'MultiLinear': set.pts = [ty, My, d2, Mc, d3, res * My, Math.max(thu, d3 * 1.01), res * My].map(v => +v.toPrecision(5)).join(' '); notes.push('MultiLinear (symmetric) through the same backbone points'); break;
        case 'ElasticPP': Object.assign(set, { E: K, epsyP: ty, epsyN: -ty }); notes.push('ElasticPP: k = Fy/dy, yield at ±dy'); break;
        case 'ElasticPPGap': Object.assign(set, { E: K, Fy: My, gap: +(o.gap ?? 0.01) }); notes.push('ElasticPPGap: k = Fy/dy; sign of Fy and gap = direction'); break;
        case 'Elastic': case 'ENT': Object.assign(set, { E: K }); notes.push('Stiffness k = Fy/dy'); break;
        case 'ViscousDamper': { const v = +o.vref || 0.5, Fd = +o.Fd || 500, a_ = +o.alphaV || 0.35; Object.assign(set, { Cd: +(Fd / Math.pow(v, a_)).toFixed(3), alphaV: a_, K_el: +o.Kel || 100000 });
          notes.push(`ViscousDamper: Cd = Fd / v^α = ${(Fd / Math.pow(v, a_)).toFixed(2)} (Fd = ${Fd} kN at v = ${v} m/s); K = axial stiffness of the brace/damper`); break; }
        case 'MinMax': { const im = Mdl && (Mdl.materials || []).find(x => x.name === m.inner); const cc = im && im.type === 'Concrete';
          Object.assign(set, cc ? { minStrain: -(+im.ecu || 0.0035) * (+o.conf > 1 ? 3 : 1), maxStrain: 1.0 } : { minStrain: -(+(im && im.eps_ult) || 0.09), maxStrain: +(im && im.eps_ult) || 0.09 });
          notes.push(cc ? 'MinMax on concrete: fails at −εcu (×3 if confined), no tension limit' : 'MinMax on steel: fails at ±εu (fracture / buckling limit)'); break; }
      }
    }
    return { set, notes };
  };

  // initial stiffness of a (force-deformation) material, used to split hinge rotation into elastic + plastic parts
  Mat.k0 = (m) => {
    if (!m) return 0; const d = Mat.uniax(m), a = d.args, f = m.type === 'Uniaxial' ? 1 : 1000;
    switch (d.type) {
      case 'ModIMKPeakOriented': case 'IMKPeakOriented': return a[0];
      case 'Hysteretic': return a[0] / (a[1] || 1);
      case 'Pinching4': return a[0] / (a[1] || 1);
      case 'MultiLinear': return a[1] / (a[0] || 1);
      case 'BoucWen': return a[1];
      case 'ElasticPP': case 'Elastic': case 'ENT': return a[0];
      case 'Steel01': case 'Steel02': return a[1];
      case 'SteelMPF': return a[2];
      case 'Steel4': case 'Hardening': case 'UVCuniaxial': return a[0];
      case 'SteelFractureDI': return a[2];
      case 'Dodd_Restrepo': return a[4];
      default: return (m.E || 0) * f;
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
