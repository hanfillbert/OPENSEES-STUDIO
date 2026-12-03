# Changelog — OpenSees Studio

## 1.7 (continued) — menus and table chooser
- Menu bar reorganised with submenus: File (New, Open, Close, Save, Save As, Import ▸, Export ▸, Create Video ▸, Capture Picture, Create Report, Project Information, run folders & logs, Examples ▸), Edit, View (3D / plan / elevation, display options, zoom steps, **visibility**: show selected only, invert, hide selected, previous, show all), Define (Section Properties ▸, Spring Properties ▸, Functions ▸ …), Draw (Beam/Column/Brace ▸, Floor/Wall ▸, snap, story scope), Select (Select ▸ / Deselect ▸, invert, previous, clear), Assign (Joint ▸, Frame ▸, Shell ▸, Joint/Frame/Shell Loads ▸), Analyze (check, cases to run, options, solver, run, merge results, analysis messages, run log), Display (undeformed F4, load assigns, deformed F6, modal, story plots, pushover, hinge results, Show Tables), **Design** (checks from the results: drift, soft story, torsion, strong column–weak beam, ASCE 41 performance point — no member design yet), Options, Help. New shortcuts (Ctrl+O, Shift+Ctrl+S, Ctrl+E database, Ctrl+K/J/Q, Ctrl+R, Ctrl+W, F1, F3, F4, F6, F10, Ctrl+L panels).
- **Show Tables** now opens a chooser: tree MODEL DEFINITION / ANALYSIS RESULTS with categories (System Data, Property Definitions, Load Pattern / Load Case Definitions, Connectivity, Miscellaneous; Run Information, Joint / Element / Structure Output), counts “x of N tables selected”, Select Load Patterns / Load Cases / Combos, option *Selection only*. The table window lists every chosen case and combination in one table (columns Output case, Step = MAX / MIN for combinations); switch tables with the list, export one or all to Excel. New table: strong column – weak beam.
- Project information (name, project, client, engineer, company, location, notes) saved in the model; Save As; capture of the current view as PNG; analysis messages / run log window.

## 1.7 (continued) — results per load combination
- Show Tables: story displacements, drifts, story shear and story stiffness now also for **load combinations** (linear add and envelope, nested combinations, response-spectrum cases as ±; value max / min). Works on older result files too (combined in the app from the case results and the combination definitions of the open model).
- New table **Drift check: all cases & combinations** — max drift X / Y, story, ratio to the limit, OK / EXCEEDS for every case and every combination (max and min) in one table.

## 1.7 (continued) — selection, tables, resume
- **Resume a stopped run**: the runner rewrites its results file after every case and saves partial results of long pushover / time-history cases every 10 min (Analysis Options); the app marks such processes *incomplete* (or cancelled) and still loads what was saved. The Run window shows the latest earlier run of the model (finished / still to run) and offers **Resume**: finished nonlinear cases are reused when model and case are unchanged (fingerprints), only the rest is run, and everything is merged into one result. An interrupted case restarts from its beginning (OpenSees cannot restore the state of every element/material).
- **Select menu**: joints, supports, columns, beams, braces, slabs, walls, links; invert; previous selection (Ctrl+P); **Select / Deselect by Properties** (Ctrl+Shift+S) — object type, story, frame / shell section, material, grid line X / Y, loaded pattern; add / remove / replace with a live count.
- **Story scope** in the toolbar: One story / All stories / Similar stories — for drawing and for clicking / box-selecting in plan view. Stories & Grids has a new column *Similar to*.
- **View › Show Tables** (Ctrl+T, also in the model tree and the post-processing dock): 21 model tables and 16 result tables (incl. mass and centre of mass per story, assembled joint masses, material take-off, periods, base and joint reactions, story displacements / drifts / shear, story stiffness with the SNI 1726 soft-story check, torsional irregularity max/avg drift, frame forces, hinges, capacity curve, NLTHA peaks); case / value / story filters, row search, Excel / CSV / copy, and export of several ticked tables to one Excel file.

## 1.7 — 2026-12-03
- **Define › Hinges, Springs, Gaps & Dampers** (new window, also in the model tree): every uniaxial force–deformation law in kN, m, rad, s, grouped by use — Plastic hinge (M–θ): IMKPeakOriented, ModIMKPeakOriented, Hysteretic, Pinching4, Steel01/02, ElasticPP, MultiLinear · Spring / link / isolator (F–Δ): Elastic, ElasticPP, Steel01/02, BoucWen, MultiLinear, Hysteretic · Gap / contact / impact: ElasticPPGap, ENT · Damper: ViscousDamper · Wrapper: MinMax. Plot axes and units follow the group (M–θ, F–Δ).
- **Define › Material** now holds only Concrete, Rebar and Steel (stress–strain in MPa, with unit conversion and confinement).
- Concrete01/02/04 and SteelMPF as raw uniaxial laws are no longer offered (they duplicated Define › Material without unit conversion); old models that use them still open and run (group “Legacy”, with a note).
- Hinge material lists in Frame Sections show only hinge/spring laws. The RC-section backbone in the calculator is offered only for plastic hinges.
- About shows the build (date + commit), so two builds of the same version can be told apart. The numbered release v<version> is now updated with every build (before, v1.6 kept the first 1.6 build, from before the fix of the missing NLTHA/DEAD/MODAL results).

### 1.6 — plastic hinge workflow (no more material ↔ section loop)
- Frame Section › Behavior = Hinge now has **Hinge properties = Automatic IMK from this section** (default for RC sections): ν, L, n, θu are entered in the section; the IMKPeakOriented material `IMK_<section>` is created/updated automatically (also at every Run) and the elastic EI modifier is set. Defaults: ν = 0 for beams, 0.1 for columns; L = mean length of the members using the section.
- **Choose a material** remains for advanced users (direct-input IMK, Hysteretic, Pinching4, non-RC sections); existing models with their own hinge materials keep them.
- Materials dialog: section-generated IMK materials are marked as such; IMK materials show a tip pointing to the section route.
- Section tools button renamed “Use these values as this section’s automatic hinge”. Quick Guide step 4 rewritten. Test: test/auto_hinge.js.

## 1.6 — 2026-12-02
- **Quick Guide rewritten** (Help › Quick Guide): workflow Grids → Materials (parameter calculator, override) → Sections (behavior, confinement, walls) → plastic hinges IMK (Section tools, one IMK per section/axial load/length) → loads → load cases & Run (case selection, solver, parallel) → results (post-processing, modal results, charts & Excel, dashboard, Open Run Results).
- New example **Gedung10_RangkaTanpaDinding_SendiPlastis**: the same 10-storey building as a moment frame without shear walls, lumped IMK hinges in beams and columns, El Centro ×1.5, Chi-Chi ×3.5 and pushover to collapse — hinges spread over many floors (in the wall buildings the walls take most of the lateral load and the hinges stay near the walls).
- **Fix (root cause of the missing NLTHA / DEAD / MODAL results):** with a long model name the run folders of the parallel processes were cut to the same 60 characters, so all processes of a run wrote into ONE folder and overwrote each other's results file — only the cases of the last process to finish survived. Every process now has its own folder (case name kept, plus a unique id). Checked: model "Gedung 10 lantai - shear wall - sendi plastis (lumped IMK)", 3 parallel processes → DEAD, MODAL, GRAV-NL, NLTHA-ElCentro-X, NLTHA-ChiChi-X and PUSH-COLLAPSE-X all loaded.
- **Desktop / exe icon redrawn from the logo:** full-bleed icon (no transparent margin) rendered from the logo SVG at every Windows size (16–256 px); the small sizes (16–32 px) use thicker lines and larger hinge dots so the sway frame stays recognizable. Installer shortcuts point to the icon explicitly and refresh the Windows icon cache; the window icon uses it too.
- **Run window:** the load cases to run are chosen directly in the Run window (tick boxes with All / None / Only nonlinear, number selected, parallel setting) — "Choose cases…" no longer closes the Run window. After the run the GUI names every selected case that has no results. In the earlier report only PUSH-COLLAPSE-X was ticked to run (the log shows one process with only that case), which is why NLTHA was missing.
- **Fix: finished cases treated as failed.** A process now counts as finished when its results file exists (an OpenSees crash while the process shuts down could give a non-zero exit code after the results were saved, and the GUI dropped those cases); the runner leaves with exit code 0 right after saving.
- **File › Open Run Results:** lists every run in the working folder with all its processes (state, exit code, result files and sizes, end of the log) and loads the merged results of all processes — the way to recover NLTHA results of a parallel run, and to see why a process stopped. Each run folder now has a status.json.
- **Fix: NLTHA results could not be opened after a run.** Results files are now strict JSON (NaN / Infinity from a diverged step or an infinite residual norm are written as null — JavaScript cannot read them), the GUI also reads older files that contain them, and the stored steps are limited by size (see 1.5). Checked end-to-end: run → all cases (incl. NLTHA) load and display in Post-processing.
- **Fix: closing a window with × (or Cancel) now discards the changes** made in it (materials, sections, load cases, options …); changes are kept only with OK / Apply. A toast confirms when changes were discarded. The dashboard keeps its layout when closed.
- **About** shows the current program version, the OpenSees engine version found on this computer (or of the loaded results), processors, RAM and the working folder.
- **Modal results window** (Analyze › Modal Results, or the button in the results panel): period T, frequency f, ω, participation factors Γx/Γy, effective modal masses, mass participation ratios Ux/Uy/Uz and cumulative ΣU, dominant direction, the mode at which 90 % is reached (SNI 1726 / ASCE 7), cumulative-mass chart, Excel export. The results table "modal" shows the same columns.

## 1.5 — 2026-12-02
- **Fix: time-history results missing / GUI crash with large fiber models.** One stored step of the 10-storey fiber building was ~0.5 MB (fiber states + frame forces), so a time history with 300+ stored steps produced a 150–300 MB results file that the GUI could not load (only the smaller pushover case appeared). The stored steps are now limited by size (Analysis Options › Max. size of stored steps per case, default 60 MB; the log reports the number kept). A parallel run also writes merged_results.json in the main run folder, and the GUI reports any analysis process that did not finish.
- **Dashboard fully customizable per panel (⚙):** title, axis labels, x/y ranges, line width, colours per series, legend names and position (or hidden), backbone on/off, columns spanned; the bottom strip too. Global: style, font size, line width, grid lines, legend position. **Templates:** save the whole layout/style on this computer, apply it to any case or model, export / import as a .json file.
- **Parallel analysis on this PC** (Analyze › Analysis Options › Computer): number of parallel processes (Auto = half the logical processors ≈ physical cores, max. one per 2 GB RAM; or 1–32) and math threads per process. Heavy nonlinear cases (pushover, time history, IDA) run in separate processes at the same time (each recomputes its preceding gravity case); linear / modal / RS cases and combinations stay in the main process; results are merged automatically. Stored per computer (not in the model), so an i7 and an i9 can use different values.
- **Export to Excel everywhere:** every chart card (Excel / CSV / PNG), results tables (all rows), "⤓ Export all data to Excel" for a case (all step series, capacity curve + backbone, time histories, story results, modes, convergence, hinges), the dashboard ("Data → Excel": one sheet per panel; profiles with min / max / current step), material test curves and section M–φ / P–M curves. Real .xlsx files (numbers stay numbers), written without extra libraries.
- **Backbone (skeleton) curve:** "Backbone" button on every chart (points where the response exceeds its previous maximum excursion, positive and negative), a dashboard option for hysteresis panels, and included in the exports.
- **Clean "paper" dashboard style** (Preset: clean paper figure): centered title, "3D Model of the Structure", base shear vs roof displacement (X & Y), displacement time history (X & Y) and the acceleration time history under the 3D view; matplotlib-like axes, grid and legends. New multi-series panels (X & Y together).
- **Parameter calculator for every uniaxial model:** IMKPeakOriented, ModIMKPeakOriented, Hysteretic, Pinching4, BoucWen, MultiLinear, ElasticPP, ElasticPPGap, Elastic/ENT — backbone either from an RC frame section (moment–curvature bilinear + Haselton & Deierlein 2008, spring stiffness (n+1)·6EI/L) or entered directly; ViscousDamper from the damper force at a reference velocity; MinMax limits from the wrapped material. Same Generate / Override / Auto-generate table as for concrete and steel.
- Masonry infill: Em from the unit type (clay brick 550 f′m, concrete block 900 f′m — TMS 402 / ASCE 41) or custom.
- **Nonlinear shell walls (ShellLayered) upgraded:** element choice ASDShellQ4 (recommended) / ShellDKGQ / ShellNLDKGQ / ShellMITC4; concrete law ASDConcrete3D (plastic-damage, PlateFiber wrapper; options IMPL-EX and crack planes) or PlasticDamageConcretePlaneStress; number of core layers; boundary zones (bFrac·Lw at both panel ends) with their own ρB and confined concrete. Captures flexure–shear interaction that MVLEM_3D (elastic shear) does not. New examples: 10-storey building with shell walls (lumped hinges / fiber).
- **Parameter calculator** in Define › Materials (concrete, rebar, steel): enter f′c and choose the rules for Ec (SNI 2847/ACI 318 4700√f′c, ACI with unit weight, fib MC2010), ft (0.33√f′c, 0.62√f′c, MC2010) and εc0 (0.002, Chang–Mander, MC2010) → "Generate parameters" fills every argument of the chosen model (Concrete06 n/k, Concrete07/ConcreteCM r, ConcreteD αc/αt, …) and lists the formulas used. A table shows every generated value with an **Override** tick box: ticked parameters keep your own value on every re-generate ("Clear overrides" resets them); optional **Auto-generate** re-computes as soon as an input (e.g. f′c) changes. Inputs and overrides are saved with the material. Rebar: grade (BJTS 280/420A/420B/520, ASTM A615/A706, BJ 41, custom) → fy, fu, b, R0/cR1/cR2, ReinforcingSteel εsh/εult/Esh.
- Material preview: compression envelope for every concrete model (Popovics, Thorenfeldt, Tsai/Chang–Mander, GB 50010, Lam & Teng) when no JS cyclic port exists.
- **Convergence:** a failed step is now finished with adaptive sub-steps (what is left of the step divided by 5, 25, 125 — time steps by n, 5n, 25n), each sub-step with the algorithm fallbacks, and as a last resort with the tolerance relaxed ×10 / ×100 (reported in the log). Applies to pushover and time history. With it the Concrete06 fiber portal now reaches the 2 % drift target (it stopped at 0.3 %).
- Concrete04: default εt raised to 0.001 (εt = 0.0002, just above ft/Ec, stopped a confined fiber column at 0.3 % drift in the CI test; 0.001 or ft = 0 run to the target). A warning is shown for very short tension branches; ft = 0 gives the no-tension form.
- **Concrete library extended** (Define › Materials, type Concrete): Concrete06 (Thorenfeldt), Concrete07 (Chang–Mander, simplified cycles), ConcreteCM (Chang–Mander, full cycles), ConcreteD (damage-plasticity), FRPConfinedConcrete02 (FRP-confined), Concrete02IS (Concrete02 with free E0), Concrete01WithSITC (crack closure), ASDConcrete1D (plastic-damage, optional regularization). Arguments follow the OpenSeesPy documentation, compression entered positive in the dialog and sent negative to OpenSees; empty "auto" fields use Collins/Chang–Mander formulas from f′c. The core confinement factor K of fiber sections also applies to the new models (except FRP, whose confinement comes from the jacket). Concrete04 now also uses K. FRPConfinedConcrete02 is back: OpenSees 3.8 needs ec0 and ecu NEGATIVE (the documentation lists them positive, which gives ~0 stress) — found with the CI material test.
- **Concrete confinement in RC fiber sections** (Define › Frame Sections, behavior Fiber): new "Confinement model" — *Factor K* (as before), *Mander (from ties)*: f′cc, εcc and εcu computed from tie diameter, spacing and legs (Mander, Priestley & Park 1988) and applied to the core concrete of any concrete model; *ConfinedConcrete01* (Braga, Gigliotti & Laterza 2006) built from the section geometry (hoop layout auto: S1 square, R rectangular, C circular); *FRP jacket* (FRPConfinedConcrete02, Teng et al. 2009, whole section): circular → -JacketC from the jacket; rectangular → -Ultimate point from ACI 440.2R-17 (shape factors ka, kb, κε = 0.55, ψf = 0.95, εccu ≤ 0.01). The section window shows ρs, ke, fl′, f′cc, εcu and the OpenSees material used for core and cover. New section fields: tie spacing, tie legs, FRP thickness / modulus / rupture strain / efficiency.
- **Solver Settings** (Analyze › Solver Settings…): choose the OpenSees analysis objects — constraints (Transformation / Penalty / Lagrange / Plain), numberer (RCM / AMD / Plain), system (UmfPack, SparseGeneral, BandGeneral, BandSPD, ProfileSPD, FullGeneral; SparseSYM left out — it stopped the OpenSees process in the CI check), convergence test (NormDispIncr, EnergyIncr, NormUnbalance and relative versions) with tolerance and max iterations, algorithm (Newton, Newton -initial, ModifiedNewton, KrylovNewton, NewtonLineSearch, BFGS, Broyden), automatic fallback on/off, time-history integrator (Newmark γ/β, HHT α, Generalized-α from ρ∞, TRBDF2) and substeps. Defaults are the previous behaviour; the chosen solver is printed in the run log.
- CI "Concrete materials (real OpenSees)": every concrete model is tested in the real OpenSees at material level (monotonic, tension, cycle) and in a fiber frame pushover.
- **Fix (NLTHA with lumped hinges):** Rayleigh stiffness-proportional damping is no longer applied to zeroLength springs (Zareian & Medina 2010); it produced spurious damping moments and a false collapse.
- **New hinge material IMKPeakOriented** (current OpenSees format, all parameters positive). OpenSees 3.8 reports ModIMKPeakOriented as replaced; Section Tools now creates IMKPeakOriented. Old models with ModIMKPeakOriented still run.
- Post-processing tab without results shows a "No analysis results yet" card (Run / Import / Back) instead of the run window.
- Left panel in post-processing has tabs: Model Explorer | Charts — it never switches by itself; after a run the program stays where you are and offers "▶ Show results".
- Response dashboard formats: Landscape 16:9, Story / Reels / TikTok 9:16 (safe zones kept free), Instagram feed 4:5, Square 1:1. Videos are recorded as MP4 when the system supports it (WebM otherwise); also for the view animation.
- Real ground motions in app/contoh: El Centro 1940 N-S (USGS) and Chi-Chi 1999 CHY004-W (PEER RSN1181).
- Examples: 10-storey RC shear-wall building — (A) lumped IMK plastic hinges, (B) fiber — with NLTHA El Centro and Chi-Chi, pushover to collapse and IDA cases. Section Tools IMK procedure available to scripts (OS.SecTools.imk).

## 1.4.1 — 2026-12-02
- New application logo (sway-deformed portal with plastic hinges): exe icon, installer, start screen, title bar, favicon. Sources in brand/ (SVG + PNG 512/1024).

## 1.4 — 2026-12-02
- New contours for frames: axial N, shears V2/V3, torsion, moments M2/M3 and extreme-fibre stress (elastic estimate N/A ± M/S, MPa). Internal forces are stored with every step snapshot, so these contours and the force diagrams follow the step bar and playback.
- Response dashboard (Analyze menu or "▶ Response dashboard" in the results panel): 3D view with the current contour / damage levels, four story profiles (displacement, inter-story drift, story shear, overturning moment — minimum, maximum, current step) and the ground-acceleration (or capacity) history with a moving point. Play, PNG, and one-click video recording of the whole dashboard.
- Dashboard fully customizable: any number of panels (story profiles, any step series vs time / control variable, hysteresis, capacity, convergence), columns, 3D width, bottom strip series and title, caption, credit line, min/max envelopes on/off, colours, logos; saved with the model.
- MVLEM walls: vertical divisions per story (0 = auto, element height ≈ macro-fiber width → square mesh).
- Convergence: every step records iterations, last residual norm and how it converged (Newton / other algorithm / substeps / not converged). Charts in Post-processing (+ summary in the results panel), live in the run bar, and as dashboard panels.
- Step-following charts: the whole curve stays as it is and only a red point moves with the step / time (charts panel and the monitor in the view).
- Version shown as 1.4 (start screen, app, installer).

## 1.3 — 2026-12-01
- Start screen with features, "educational purposes only", what's new, credits and acknowledgements (Help › Start Screen).
- File › Open (and templates / examples / import) now fully replaces the model: leaves post-processing and clears old results.
- Run bar pinned under the toolbar: the progress bar always stays; details (per-process bars, log, live chart) fold away.
- Live response chart while running (roof displacement vs base shear / time); axes grow to the largest value reached.
- Post-processing: charts in the left panel (resizable), 1 / 2 / 4 model views (3D, top, front, side), red step marker on step-based charts.
- New display mode "Deformed shape + plastic hinges (no contour)".
- Explorer panel can be hidden (‹ tab, Display menu, Ctrl+E).
- Define / Assign editors are floating pop-up windows (drag the title, resize from the corner).
- Assign › Loads… / toolbar Load: one entry for joint, frame and area loads, chosen from the selection; assigned loads are shown in the view.
- Start screen wording updated.
- Left (Model explorer) and right (Properties / Results) panels can be hidden completely and restored from the View menu (Ctrl+E, Ctrl+Shift+E). The "Display" menu is now "View".
- Model display options grouped (Shape, Plastic hinges, Damage, Overlays); only the options that apply to the model and case are shown.
- Time-history charts added and shown by default: base shear vs time, roof displacement vs time, ground acceleration vs time, roof displacement vs base shear, energy vs time.
- Compact one-row toolbar with smaller icons.
- Charts follow the step / time: red marker on pushover, time-history and custom step charts; story profiles draw the profile at the current step over the final / envelope one; the monitor overlay follows playback smoothly.
- Add Load Pattern: unique names, and a linear static load case with the same name is created (as in ETABS).
- Remaining Indonesian texts translated; consistent English UI.

## 1.2.3 — 2026-12-01
- **Bug fix (plastic hinges, fiber elements):** hinges were flagged "B" when OpenSees 'plasticDeformation' exceeded 2e-4 rad. For RC that quantity also contains concrete cracking, so cracked but elastic members (e.g. lightly loaded top-storey columns) showed false hinges. B now requires steel yield (|eps_s| >= fy/Es) in the end integration section; theta_p for IO/LS/CP is counted from that moment. Verified with real OpenSees: shear-wall exercise (drift 0.14%) now shows 0 hinges; portal Exp 1 first yield at 3.5 mm top displacement.

## 1.2.2 — 2026-12-01
- Smooth animation: playback and video export now interpolate the displacements between stored steps (60 fps).
- Export Animation dialog: video duration, frame rate (30/60), hold last frame; hint to raise Stored steps for time histories.
- Step bar: playback duration selector (4/8/15/30 s).
- UI: remaining Indonesian labels translated (Analysis Options, Create Report, toasts).

## Validation — 2026-12-01
- app/contoh/Noh2017_Exp1_FBN_bare.oss.json and Noh2017_Exp2_M1_bare.oss.json: bare RC frames of Mohammad Noh et al. (2017), Model 1 (fiber, forceBeamColumn 5 IP, Concrete01 K = 1.3, Steel02). Generator: test/val_noh2017.js.
- New CI workflow "Validation (real OpenSees)" runs them with OpenSeesPy 3.8 and prints the curves (tools/print_curves.py).
- Result: peak base shear 30.6 kN (Exp 1, exp. ≈ 44) and 30.9 kN (Exp 2, exp. ≈ 37); beam flexure governs with the Table 5 data.

## 1.2.1 — 2026-12-01
- Fix: Windows build failed because files were read with the Windows default encoding (cp1252). build.py and the runner now always use UTF-8.
- Fix: the windowed exe could lose its console output while running an analysis; stdout/stderr are now re-attached to the GUI pipe.
- Build now uses Python 3.12 with OpenSeesPy ≥ 3.8 (the Windows OpenSeesPy 3.8 wheel supports Python 3.12 only; older ones failed to load their DLL).
- CI: a second smoke test runs OpenSees *inside the packaged exe* (cantilever, tip displacement vs PL³/3EI).

## 1.2 — 2026-12-01
- Fixed: File/Edit/… menus were clipped by the title bar.
- View navigation: Orbit / Pan / Zoom modes for the left mouse button, Zoom in/out, 3D presets (Isometric, Top, Front, Side).
- Snapping: grid intersections, joints, midpoints, 1/4 · 1/3 points, along grid lines (Plan), Ortho (F8); the snap type and coordinates are shown at the cursor.
- Editing: Copy (Ctrl+C), Paste with offset/copies or to a story (Ctrl+V), Move (Ctrl+M), linear Replicate (Ctrl+D); loads, releases and supports travel with the objects.
- Quick assign panel for multi-selections: section, releases, frame type, frame/area loads, supports.
- CI: GitHub Actions workflow that builds the Windows app (GUI + Python + OpenSeesPy) and the installer, with an OpenSeesPy smoke test.

## 1.1
- English user interface, drafting-sheet theme (light/dark), docked editors, Pre-processing / Analysis / Post-processing tabs, Plan @ story and Elevation @ grid selectors.

## 1.0 and earlier
- See the User guide (Help › Quick Guide) for the feature list: materials, fiber/hinge elements, MVLEM walls, isolators, IDA/fragility, ASCE 41 tools, report, ETABS/SAP2000 import, local runner with progress.
