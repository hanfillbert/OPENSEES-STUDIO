# OpenSees Studio — Roadmap (mulai versi 1.8, 3 Desember 2026)

Fokus: **gedung beton bertulang dan baja** (rangka, dinding, bresing, komposit). Tujuan: OpenSees Studio dapat dipakai **untuk riset** (S3: studi parametrik, fragilitas, validasi eksperimen) dan
**untuk proyek praktis** (pemodelan cepat, pengecekan SNI, laporan). Satuan tetap kN, m, s (material MPa, penampang mm);
tekan negatif di OpenSees. Setiap butir: commit kecil, uji Node + uji dengan OpenSees asli, CHANGELOG diperbarui.

Status: ✓ selesai · ▶ sedang dikerjakan · ○ antre · ◐ sebagian sudah ada (dikembangkan)
Kolom R/P: R = terutama untuk riset, P = terutama untuk proyek praktis.

## Fase A — fondasi pre/post-processor (sedang berjalan)

| # | Butir | R/P | Status |
|---|---|---|---|
| A1 | Drift SNI 1726 §7.8.6 dengan Cd, Ie, ρ dan Δa/hsx (Analysis Options) | P | ✓ 1.8 |
| A2 | Peringatan FRP fl/f′c < 0,08 (ACI 440.2R-17 §12.1) | R/P | ✓ 1.8 |
| A3 | Command Inspector: perintah OpenSees per objek + ekspor skrip .py / .tcl yang mudah dibaca | R | ✓ 1.8 |
| A4 | Rigid end offset / zona kaku joint balok–kolom (`geomTransf ... -jntOffset`) | P | ✓ 1.8 |
| A5 | Pemeriksa model sebelum Run (mekanisme dari eigen, node lepas, massa nol, material/penampang hilang) | P | ✓ 1.8 |
| A6 | Fiber section viewer: tegangan/regangan semua serat per step, garis netral, leleh/crushing | R | ✓ 1.8 |
| A7 | Import DXF (grid, frame); Display Units untuk dialog input dan grafik | P | ◐ 1.8 (DXF + isian dialog selesai; grafik belum) |

## Fase B — pemodelan nonlinear lanjut

| # | Butir | R/P | Status |
|---|---|---|---|
| B1 | Dinding interaksi geser–lentur SFI-MVLEM-3D | R | ✓ 1.8 (konvergensi pushover masih perlu langkah kecil) |
| B2 | Kolom getas geser (pegas geser Hysteretic, Vn ACI 318-19 + batas drift Elwood–Moehle) untuk gedung lama | R/P | ✓ 1.8 |
| B3 | Bond-slip dasar kolom (Bond_SP01, zeroLengthSection) | R | ✓ 1.8 |
| B4 | SSI: pegas fondasi PySimple1 / QzSimple1 / TzSimple1 | R/P | ✓ 1.8 (sebagai DOF pegas tumpuan / link) |
| B5 | BRB (truss + Steel02/SteelBRB bila tersedia) dan friction pendulum 3D | R/P | ✓ 1.8 (BRB truss + KF, regangan inti, ω/β; FP: singleFPBearing dua arah geser) |
| B6 | Progressive collapse: skenario pelepasan kolom (GSA/UFC) dengan element removal | R/P | ✓ 1.8 (case ColumnRemoval) |
| B7 | Investigasi gedung 10 lantai: base shear pushover model A terus naik; NLTHA model D berhenti di 2,745 s | R | ✓ 1.8 (A: kolom tepi dinding elastis aksial → fiber + peringatan; D: IMPL-EX pada dinding shell) |

## Fase F — khusus gedung beton dan baja (prioritas setelah fase B)

| # | Butir | Status |
|---|---|---|
| F1 | Sambungan baja semi-kaku: pegas M–θ di ujung balok (kurva Kishi–Chen / Richard–Abbott atau masukan langsung) | ✓ 1.8 |
| F2 | Sendi balok baja otomatis dari penampang (IMK, Lignos & Krawinkler 2011), termasuk sambungan RBS | ✓ (sudah ada di fase G: SecTools.imkSteel) |
| F3 | Penampang komposit: CFT (tabung baja isi beton, beton terkekang) dan SRC (profil baja dalam beton) sebagai fiber section | ✓ 1.8 (EIeff AISC I2, fiber CFT/SRC) |
| F4 | Balok komposit baja–pelat beton (lebar efektif, kekakuan dan kuat momen positif/negatif) | ✓ 1.8 (AISC I3, Itr/Ilb, fiber pelat) |
| F5 | Tekuk lokal baja pada fiber (sayap/badan) dan fatigue (◐ fatigue Uriz–Mahin sudah ada) | ✓ 1.8 (σcr pelat + envelope Hysteretic, fatigue) |
| F6 | Bresing konsentris tekuk global (◐ sudah ada: sub-elemen + camber + Corotational) → plat buhul, fraktur fatigue, BRB | ✓ 1.8 (pegas gusset Hsiao, fatigue, BRB) |
| F7 | Rangka bresing eksentris (link geser EBF) | ✓ 1.8 (pegas geser link, cek rotasi AISC 341) |
| F8 | Panel zone baja (◐ sudah ada: Krawinkler) → panel zone / joint beton (Joint2D-style pegas geser joint) | ✓ 1.8 (pegas joint ASCE 41 + cek geser joint ACI §18.8) |
| F9 | Dinding beton: balok kopel (tulangan diagonal), dinding berpasangan, dinding-rangka; desain dinding SNI 2847 | ✓ 1.8 (balok perangkai diagonal, cek dinding §18.10; dinding berpasangan = dinding + balok perangkai) |

**Di luar lingkup** (fokus gedung beton dan baja): jembatan, geoteknik kontinum (elemen tanah quad/brick, likuifaksi),
kebakaran/termal, fluida. SSI hanya sebatas pegas fondasi (B4).

## Fase G — desain otomatis ACI 318-19 / AISC 360-16 → analisis nonlinear (permintaan 3 Des 2026, dikerjakan sekarang)

Alur yang dituju: model → analisis linear → **desain otomatis** (tulangan / profil dipilih program) → penampang hasil desain
langsung menjadi **model nonlinear** (fiber terkekang, sendi IMK, material baja) → pushover / NLTHA. Standar desain: **ACI 318-19**
(beton) dan **AISC 360-16 + AISC 341-16** (baja, LRFD). Pengecekan yang sudah ada tetap dipertahankan (isinya sama dengan SNI 2847:2019 /
SNI 1729:2020); label menu dan laporan memakai ACI / AISC.

| # | Butir | R/P | Status |
|---|---|---|---|
| G1 | Pustaka material baja OpenSees 3.8 lengkap untuk gedung: Steel4 (isotropik + kinematik), UVCuniaxial (Hartloper–de Castro–Lignos), Dodd_Restrepo dan ReinforcingSteel dengan tekuk tulangan (DMBuck/GABuck) dan fatigue untuk tulangan, SteelFractureDI (fraktur bresing), Hardening — hanya yang benar-benar ada di OpenSees 3.8 (dicek dengan OpenSeesPy 3.8) | R/P | ✓ 1.8 (SteelBRB tidak dipakai karena tidak terdokumentasi; BRB memakai Steel4) |
| G2 | Label desain ACI 318-19 / AISC 360-16 di menu, tabel dan laporan (pengecekan lama dipertahankan) | P || ✓ 1.8 (menu, tabel dan laporan memakai ACI 318-19 / AISC 360-16, label SNI sebagai "identical to") |
| G3 | Desain otomatis balok beton SRPMK (ACI 318-19 §9, §18.6): tulangan atas/bawah per ujung–tengah, sengkang, syarat daktail | P | ✓ 1.8 (2 lapis tulangan) |
| G4 | Desain otomatis kolom beton (ACI 318-19 §10, §18.7): tulangan memanjang dari P–M–M, sengkang Ash, kolom kuat–balok lemah 1,2 | P | ✓ 1.8 |
| G5 | Desain otomatis baja (AISC 360-16 Ch. E/F/G/H + AISC 341-16 SMF/SCBF): profil teringan dari database yang lolos, rasio kekompakan seismik, SCWB, kelangsingan bresing | P | ✓ 1.8 |
| G6 | Hasil desain → model nonlinear satu klik: fiber beton terkekang Mander dari sengkang hasil desain, sendi IMK otomatis, fiber baja Steel02/Steel4/UVC; siklus desain–analisis ulang sampai stabil | R/P | ✓ 1.8 (satu klik ke fiber/sendi; siklus desain–analisis ulang otomatis di Design › Optimize Design, H4) |
| G7 | Laporan desain (per elemen, rasio, tulangan / profil terpilih) siap cetak | P | ✓ (di dalam I3: ringkasan + lampiran) |

## Fase H — melengkapi alur desain → kinerja (permintaan 3 Des 2026, setelah fase G)

| # | Butir | R/P | Status |
|---|---|---|---|
| H1 | Sambungan momen baja prakualifikasi AISC 358-16 (RBS, WUF-W, end-plate): cek desain + sendi nonlinear otomatis di lokasi sendi (RBS: IMK Lignos–Krawinkler pada penampang tereduksi) | R/P | ✓ 1.8 (RBS, WUF-W; end-plate belum; panel zone & las belum dicek) |
| H2 | Pembanding desain–kinerja: rasio D/C desain ACI/AISC berdampingan dengan status sendi / fiber nonlinear per elemen (pushover, NLTHA), di tabel dan tampilan 3D | R/P | ✓ (tabel Results, mode warna 3D, bagian laporan) |
| H3 | Desain kapasitas otomatis: kolom kuat–balok lemah dan panel zone (beton §18.8 joint shear, baja AISC 341 E3.6e doubler plate) dengan usulan perbaikan penampang | P | ✓ (cek per joint: SCWB beton & baja, joint shear, panel zone + doubler plate, usulan perbaikan + Go to) |
| H4 | Optimasi desain: penampang paling ringan / murah yang memenuhi ACI/AISC (dan opsional target drift nonlinear), iterasi desain–analisis otomatis | R/P | ✓ (iterasi otomatis di program desktop: desain → apply → resize RC 50 mm / kekakuan untuk drift linear, biaya per iterasi; target drift nonlinear belum) |
| H5 | Perkiraan kuantitas material: volume beton, berat tulangan (dari tulangan hasil desain), berat baja; tabel per lantai / per jenis elemen | P | ✓ (beton netto, bekisting, tulangan memanjang + sengkang + ρ shell, baja; per lantai/jenis, rasio kg/m³ & per m² lantai) |
| H6 | Desain pelat dua arah dan fondasi ACI 318-19 (footing, pile cap) | P | ✓ (pelat Wood–Armer + As min/spasi, punching §22.6, footing dan pile cap per kolom) |

## Fase I — proyek gedung: kombinasi, sistem struktur, laporan (permintaan 3 Des 2026, prioritas tinggi setelah H1)

| # | Butir | R/P | Status |
|---|---|---|---|
| I1 | Load Combination Generator SNI 1726:2019 (= ASCE 7-16): input SDS, SD1, R, Ω0, Cd, Ie, ρ, kategori risiko → kombinasi kekuatan dan layan otomatis, efek vertikal 0,2·SDS·D, kombinasi dengan Ω0, arah ortogonal 100/30 | P | ✓ |
| I2 | Sistem struktur: beton SRPMB/SRPMM/SRPMK (OMF/IMF/SMF), baja SRPMB/SRPMM/SRPMK (OMF/IMF/SMF), SRBKB/SRBKK (OCBF/SCBF), SRBE (EBF) — mengisi R, Ω0, Cd untuk I1 dan memilih aturan detailing / desain kapasitas (ACI 318-19 Bab 18, AISC 341-16) di desain otomatis | P | ✓ (EBF link dan BRB belum didesain) |
| I3 | Laporan struktur bergaya konsultan (Word/PDF): material, beban, kombinasi, periode, partisipasi massa, base shear dan skala, drift, P-Δ, hasil desain per elemen, hasil nonlinear | P | ✓ |
| I4 | Beban gempa statik ekuivalen otomatis per lantai SNI 1726 §7.8: Ta / Cu·Ta, Cs dengan batasnya, eksponen k, distribusi Fx = Cvx·V di pusat massa + eksentrisitas 5 %, load pattern EQX/EQY terisi sendiri (angin tidak dikerjakan) | P | ✓ (dialog Auto Seismic Loads, tabel, beban dibuat saat analisis) |

## Fase T — Show Tables lengkap (permintaan 3 Des 2026, setelah I1)

Melengkapi Show Tables sampai setara daftar tabel perangkat lunak gedung pada umumnya, sebatas yang relevan untuk OpenSees.

| # | Butir | R/P | Status |
|---|---|---|---|
| T1 | Model: project information, material per jenis (beton, baja, tulangan, kurva tegangan-regangan), section per jenis (baja I, beton persegi/bulat, tulangan balok dan kolom), ukuran tulangan, panel zone, diaphragm, massa per group, load case per jenis (static, modal, RS, pushover, TH), fungsi RS/TH, releases, end offsets, local axes, connectivity per jenis (joint/balok/kolom/bresing), restraints, analysis options, seismic design data, material list per story / jenis objek / section | P | ✓ |
| T2 | Hasil: analysis messages, joint drift, story max/avg displacement, kecepatan/percepatan joint (relatif & absolut) dan story acceleration (TH), gaya elemen kolom/balok/bresing terpisah, element joint forces, modal load participation, modal participation factors, RS modal info, diaphragm forces | P | ◐ (belum: element joint forces global, modal direction factors, static load participation, diaphragm forces terpisah — story forces sudah memuat gaya per lantai) |
| T3 | Desain: preferensi desain ACI 318-19 / AISC 360-16, overwrites per elemen, kombinasi desain beton/baja, gaya desain balok/kolom/bresing, ringkasan & envelope baja (balok/kolom/bresing), ringkasan & envelope beton (lentur/geser balok, PMM & geser kolom), cek joint balok-kolom ACI §18.8 (baru) | P | ✓ (preferences/overwrites berupa tabel data yang dipakai; nilai belum bisa diubah per elemen) |
| T4 | Ditunda sampai fiturnya ada: komposit, shear wall design, pelat & punching (H6), steel joist | — | ○ |
Tidak diambil (tidak relevan untuk OpenSees): tendon, fire, opsi warna/grafis, auto-mesh khusus.

## Fase V — validasi uji laboratorium (permintaan 3 Des 2026, prioritas tinggi)

| # | Fitur | Untuk | Status |
|---|---|---|---|
| V1 | Editor protokol beban siklik terkontrol perpindahan / drift: tabel amplitudo × jumlah ulangan, protokol standar ACI 374.1-05 dan FEMA 461, impor riwayat perpindahan uji dari Excel/CSV | R | ✓ |
| V2 | Impor kurva histeresis eksperimen (CSV/Excel), overlay eksperimen vs OpenSees, metrik selisih: kekuatan puncak ±, kekakuan awal / secant, energi disipasi kumulatif, kekuatan per siklus | R | ✓ |
| V3 | Mode benda uji 2D (Analyze › Laboratory Specimen 2D), template atau **dirakit sendiri di editor gambar 2D** (node, frame, dinding, panel joint, pegas, tumpuan, beban, aktuator, LVDT; pustaka material/penampang): kolom kantilever; joint balok–kolom interior/eksterior dengan model joint BeamColumnJoint (Lowes–Altoontash, BarSlip + panel), Joint2D (panel) atau kaku; dinding MVLEM / SFI_MVLEM. Parameter otomatis dari geometri dan tulangan, bisa diisi manual; panel, bar slip, momen muka kolom, regangan serat dipantau. Dinding shell berlapis: pakai model 3D dengan protokol siklik dan joint kontrol. Catatan: SFI_MVLEM siklik di OpenSees 3.8 masih sering berhenti setelah retak (monoton lancar) | R | ✓ |
| V4 | Model kontinum (elemen quad/brick dengan beton plastic-damage) untuk benda uji — **nanti** (permintaan pengguna: "Continuum nanti saja") | R | nanti |

## Fase X — evaluasi gedung eksisting (permintaan 3 Des 2026)

| # | Fitur | Untuk | Status |
|---|---|---|---|
| X1 | Dinding bata pengisi (infill) sebagai strut diagonal ekuivalen (◐ strut dasar sudah ada) → lebar strut ASCE 41-17 §11.3 (λ1, a = 0,175(λ1·hcol)^-0,4·rinf), bukaan, efek kolom pendek, cek soft story | R/P | ✓ (lebar ASCE 41-17, reduksi bukaan, batas geser bed-joint, infill sebagian → kolom pendek, tabel; soft story di tabel kekakuan tingkat) |
| X2 | Kegagalan aksial kolom setelah gagal geser (Elwood 2004, limit state aksial) dan kegagalan geser joint tanpa sengkang (pegas geser joint) | R | ✓ |
| X3 | Detail gedung lama: sambungan lewatan pendek (lap splice, ASCE 41 §10.3.5), bond-slip (B3), tulangan polos | R | ✓ |
| X4 | Material eksisting: faktor pengetahuan κ ASCE 41 §6.2.4, input hasil uji hammer / core / tarik tulangan → nilai material harapan | P | ✓ |
| X5 | Kriteria penerimaan ASCE 41 per elemen lengkap (lentur, geser, aksial; terkontrol deformasi / gaya) + usulan retrofit (tanpa perbandingan sebelum/sesudah) | P | ✓ |
| X6 | Analisis keruntuhan dengan element removal (= B6) | R/P || ✓ 1.8 (sama dengan B6: case ColumnRemoval) |

## Fase U — kemudahan all-in-one (permintaan 3 Des 2026)

| # | Fitur | Untuk | Status |
|---|---|---|---|
| U1 | Spektrum SNI 1726 otomatis dari lokasi: kota / koordinat + kelas situs → SS, S1, Fa, Fv, SDS, SD1 dari data peta resmi (bila data tidak tersedia offline, aplikasi mengatakannya dan meminta input manual) | P | ✓ (peta tidak dibundel: SS, S1 input manual; Fa, Fv, SDS, SD1, KDS, spektrum otomatis) |
| U2 | Wizard alur kerja: geometri → material/penampang → beban → seismik → analisis → desain → laporan, dengan status centang per tahap | P | ✓ (Help › Workflow Guide, Ctrl+Shift+G) |
| U3 | Copy-paste dari Excel ke tabel input (penampang, beban, koordinat) dan edit massal lewat tabel interaktif | P | ✓ (Ctrl+V blok di sel, header, joint/frame dari koordinat, bulk edit) |
| U4 | Library penampang standar: profil baja WF/H Indonesia (SNI 07-7178) dan AISC, penampang beton tipikal | P | ✓ (43 WF/H, AISC v16.0 W/HSS 1.003 profil, RC tipikal) |
| U5 | Pesan error analisis yang jelas dengan lokasi objek (mis. "kolom C12 lantai 3 tidak tersambung") dan tombol menuju objeknya | P | ✓ (lokasi lantai/grid, Go to, cek bagian tak bertumpuan, diagnosis case gagal) |
| U6 | Shortcut keyboard dan menu konteks klik kanan di tampilan 3D | P | ✓ (menu konteks objek/ruang kosong, Z, H, ?, daftar shortcut) |

## Fase C — fitur riset

| # | Butir | Status |
|---|---|---|
| C1 | Rekaman gempa: amplitude scaling ke spektrum SNI 1726 (◐ sudah ada untuk satu rekaman) → suite rekaman, **spectral matching** (wavelet adjustment ala RspMatch / frequency-domain), grafik spektrum dan rekaman sebelum/sesudah, ekspor — prioritas (permintaan 3 Des 2026) | ✓ (dialog Ground Motion Suite: wavelet + frequency-domain, scaling suite, simpan -SM/-SC, ekspor) |
| C2 | IDA → fragilitas lognormal per IO/LS/CP (◐ sudah ada) + CMR, SSF, ACMR ala FEMA P695 | ✓ 1.8 (Display › FEMA P695 Collapse Margin: ŜCT, SMT, CMR, μT dari pushover, βTOT, ACMR 10/20 %; SSF diisi pengguna dari tabel P695) |
| C3 | Sensitivitas dan Monte Carlo (f′c, fy, redaman, massa) dengan sampling LHS, banyak proses paralel | ✓ 1.8 (Analyze › Monte Carlo / Parametric Runs: LHS, statistik, korelasi Spearman; jalan paralel di app desktop atau ekspor run_all.py) |
| C4 | Scripting / batch: jalankan banyak model dari Python atau tabel Excel (studi parametrik) | ✓ 1.8 (tabel tempel dari Excel: fcF, fyF, massF, zeta, mat:/sec:/shell:/case:/func: properti) |
| C6 | Metrik kerusakan per elemen: indeks Park–Ang, energi histeresis, residual drift (◐ residual drift lantai sudah ada) | ✓ 1.8 (tabel per elemen + per lantai/gedung berbobot energi, kontur 3D Park–Ang) |
| C7 | Model besar dengan OpenSees paralel (OpenSeesMP / OpenSeesPy MPI): kelayakan di exe Windows perlu diuji dulu | ◐ kajian 4 Des 2026: paralel antar-proses sudah ada (kasus berat per proses, IDA per bagian, batch/Monte Carlo). Dekomposisi domain butuh runtime MPI (MS-MPI di Windows), peluncuran `mpiexec -n N python model.py`, perintah partition/domainChange dan solver Mumps; pip openseespy 3.8 di Linux tidak membawa mpi4py. Ini mengubah runner + paket exe → menunggu izin pengguna (perubahan arsitektur). |
| C5 | Paket validasi benchmark (Noh 2017 sudah ada; tambah benchmark PEER/NEES yang datanya terbuka) dengan laporan selisih | ◐ 1.8: 4 benchmark verifikasi solusi tertutup (Help › Verification Benchmarks, tabel selisih, semua < 0,1 %); data uji PEER/NEES belum ditambahkan (data harus diunduh dan dicek dulu) |

## Fase D — fitur proyek praktis

| # | Butir | Status |
|---|---|---|
| D1 | Laporan otomatis SNI 1726: drift (Cd, Ie, ρ), stabilitas θ per lantai, ketidakberaturan torsi dan tingkat lunak | ✓ (laporan I3: drift Cd/Ie, θ, ketidakberaturan; tabel terpisah) |
| D2 | Kasus torsi tak terduga otomatis (eksentrisitas 5 %) dan pembesaran Ax | ✓ 1.8 (e ±5 % dari I4, Ax §7.8.4.3 dari hasil, tombol Apply Ax) |
| D3 | Diafragma semi-kaku (pelat shell membran) per lantai sebagai alternatif rigidDiaphragm | ✓ 1.8 (pilihan Rigid / Semi-rigid / None per lantai) |
| D4 | Pelat dan fondasi rakit shell + pegas Winkler | ✓ 1.8 (ks per joint mesh, tanpa tarik, tabel tekanan tanah) |
| D5 | Retrofit: jaket beton, bracing baja, FRP sebagai usulan pada model (perbandingan sebelum/sesudah tidak dikerjakan, permintaan pengguna) | ✓ 1.8 (Design › Retrofit Proposal: jaket, FRP, bracing pada elemen terpilih) |
| D6 | Heatmap kerusakan per lantai (rotasi sendi / regangan beton terhadap waktu) | ✓ 1.8 (Display › Damage Heatmap per Story: θp/θCP sendi per lantai; regangan beton belum) |
| D8 | Impor SAP2000/ETABS (.s2k/.e2k): ◐ geometri, material, penampang, tumpuan sudah ada → tambah beban, load case, kombinasi | ✓ 1.8 (pola beban, beban joint/frame/area, kasus linear static + modal, kombinasi Linear/Envelope; sisanya dilaporkan) |
| D9 | Template gedung cepat (◐ template sudah ada) → wizard lantai/bentang/penampang/beban SNI | ✓ 1.8 (File › New Building Wizard: bentang berbeda, kolom bawah/atas, beban hidup per fungsi SNI 1727, spektrum + kombinasi SNI 1726) |
| D10 | Laporan proyek siap serah bergaya konsultan (Word/PDF: cover, tabel SNI, gambar); ◐ laporan HTML/PDF sudah ada | ✓ 1.8 (no. dokumen + revisi di cover/header, riwayat revisi, blok persetujuan, ringkasan eksekutif + tabel pemeriksaan SNI) |
| D11 | Pemeriksaan kinerja ASCE 41 per elemen: status lolos/gagal + usulan retrofit (◐ status sendi IO/LS/CP sudah ada) | ✓ 1.8 (warna lolos/gagal di 3D, tombol retrofit elemen gagal → D5, bab laporan + baris cek) |
| D7 | Staged construction (◐ sudah ada: zmax per tahap) — P-Δ selama konstruksi dan laporan | ✓ 1.8 (cek P-Δ per tahap dengan beban notional, θ per lantai, tabel + bab laporan) |

## Fase E — kualitas software dan bahan ajar

| # | Butir | Status |
|---|---|---|
| E1 | Undo/redo penuh (◐ ada untuk edit model) dan autosave (◐ ada di browser storage) → autosave ke file + riwayat versi model | ✓ 1.8 (File › Version History: versi tiap 5 menit bila berubah + saat Save; app desktop: file models/history, 40 terakhir; browser: 12 terakhir) |
| E2 | Manual pengguna dan tutorial langkah demi langkah di dalam aplikasi (◐ Quick Guide sudah ada) | ✓ 1.8 (Help › User Manual: 12 bab dengan daftar isi, pencarian, simpan sebagai HTML; Help › Tutorials: 3 pelajaran terpandu — gedung pertama, pushover dengan sendi plastis otomatis, NLTHA — panel kecil yang tetap terbuka, langkah maju sendiri saat model baru / hasil analisis terdeteksi) |
| E3 | Library contoh kasus terorganisir (kategori: belajar, validasi, gedung, dinding, isolasi, SSI, …) yang dibuka dari aplikasi, dengan deskripsi dan hasil acuan | ✓ 1.8 (File › Example Library: 19 contoh dalam 5 kategori — Learning, Buildings, Walls, Validation, Import — tiap contoh dengan deskripsi, langkah yang dicoba, dan acuan untuk validasi; isolasi dan SSI belum ada contohnya) |

Tidak dikerjakan (atas permintaan pengguna): perbandingan antar-run / antar-model, kalibrasi otomatis terhadap uji lab,
analisis keandalan / FEMA P-58. Ditunda pengguna: GPC/geopolimer.

Urutan kerja: A ✓ → B1–B2 ✓ → G ✓ → H1 ✓ → I1 ✓ → T1–T3 ✓ → I2–I3 ✓ (laporan interaktif) → V1–V3 validasi uji lab ✓ → H2 ✓ → C1 spectral matching ✓ → X1 infill ✓ → I4 statik ekuivalen ✓ → U1–U6 → H3, H5, H4, H6 → X2–X5 → B3–B6 → F → B7 → D → C → E. Angin dan perbandingan sebelum/sesudah retrofit tidak dikerjakan.
