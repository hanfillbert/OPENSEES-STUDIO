# OpenSees Studio — Dokumen Serah-Terima (handover)

Versi aplikasi: **1.7** (build 1248145) · tanggal: 3 Desember 2026 · pemilik: Ir. Fillbert Hanselly Njoko, S.T., M.T. (S3 Struktur ITS)
Repositori: **github.com/hanfillbert/OPENSEES-STUDIO** (branch `main`) · installer: GitHub Releases `latest` dan `v1.7`

Dokumen ini dibuat supaya Claude di akun lain bisa melanjutkan proyek tanpa riwayat chat. Unggah ke project knowledge
proyek baru, lalu minta Claude: *"baca SERAH_TERIMA.md dan repo, lalu lanjutkan"*.

---

## 1. Pembagian peran dan aturan kerja (tetap berlaku)

- **Claude**: developer penuh aplikasi desktop OpenSees Studio (pre/post-processor OpenSees). Semua coding oleh Claude:
  baca repo dulu, file lengkap, test sampai lolos, **commit kecil**, **update CHANGELOG.md**. Jangan hapus file atau
  ubah arsitektur besar tanpa izin. Laporkan dalam bahasa non-programmer, **Bahasa Indonesia**; kode, UI dan istilah
  teknis dalam **bahasa Inggris** (UI harus konsisten berbahasa Inggris).
- **Pengguna**: belajar OpenSees, membuat model, menjalankan analisis, mengirim hasil untuk di-review, menguji aplikasi.
- Tag percakapan: [BELAJAR] [REVIEW] [DEBUG] [TEORI] [BANGUN] [BUG].
- Selalu sebutkan **unit dan konvensi tanda**. **Jangan mengarang perintah OpenSees.** Koreksi pengguna dengan jujur.
- Jangan menulis "like ETABS" / "like SAP2000" di aplikasi (fitur boleh mirip, teks jangan).
- Saat mengajar: bertahap (elemen → material → fiber section → analisis → konvergensi), kaitkan dengan FEM,
  SAP2000/ATENA, beri latihan kecil dengan jawaban acuan dan rujukan.
- Saat review hasil: cek unit, keseimbangan, periode, kekakuan, pemodelan, setting analisis, konvergensi; urutkan
  temuan dari yang paling kritis; beri cara memperbaiki dan arti strukturalnya; catat bug software.

## 2. Arsitektur

| Bagian | Isi |
|---|---|
| `src/*.js` | GUI (HTML/JS murni, tanpa framework). `build.py` menggabungkan semua file + `runner.py` → `dist/index.html` (salin ke `app/index.html` untuk uji lokal). Urutan: model, xlsx, geom, matlib, hinge, analysis, view3d, ui, dialogs, edit, select, groups, design, tables, sectools, db, importer, post, post2, perf, local, splash, dash |
| `src/runner.py` | Script OpenSeesPy yang dijalankan per proses; model JSON disisipkan pada `__MODEL_JSON__` |
| `app/studio_app.py` | Server HTTP lokal + pywebview; job per proses (`/api/run`, `/api/status`, `/api/result`, `/api/runs`, `/api/run-results`, `/api/run-summary`, `/api/save-result`, `/api/ping`) |
| `app/installer.iss`, `.github/workflows/build-windows.yml` | Installer Windows (Inno Setup) + exe (PyInstaller); rilis `latest` dan `v<versi>` (diperbarui setiap build) |
| `app/contoh/` | Contoh model `.oss.json` dan rekaman gempa (El Centro 1940 NS, Chi-Chi CHY004-W) |
| `test/`, `tools/` | Uji Node (mock OpenSees di `test/mock/openseespy`), generator contoh, `tools/print_curves.py` (ringkasan hasil, status sendi per lokasi), `tools/check_cuts.py` |
| CI (GitHub Actions, OpenSees asli) | `validate.yml` (validasi Noh 2017, dinding, cek section cut), `concrete.yml` (material beton + solver, uniaxial), `building10.yml` (gedung 10 lantai a–e), `frame5.yml` (rangka 5 lantai f, g), `fetch-gm.yml` |

Satuan: **kN, m, s**; material MPa; penampang mm. Tekan **negatif** di OpenSees. Versi ditulis di `src/splash.js`
(`OS.APP_VERSION`), `app/studio_app.py` (`APP_VERSION`), `app/installer.iss` (`AppVersion`); Help › About menampilkan
versi, versi OpenSees, dan **Build** (tanggal + commit).

## 3. Fitur yang sudah ada (ringkas)

- **Material** (Define › Material): beton (Concrete01/02/04/06/07/CM/D/02IS/01WithSITC/ASDConcrete1D/FRPConfinedConcrete02),
  rebar/baja; kalkulator **Generate + Override**; confinement Factor K / **Mander** / ConfinedConcrete01 / **FRP jacket**
  (ACI 440.2R-17). Catatan: FRPConfinedConcrete02 butuh ec0/ecu **negatif**; material ber-MPa dibungkus Multiplier ×1000.
- **Hinges, Springs, Gaps & Dampers** (menu terpisah): uniaxial F–Δ / M–θ dikelompokkan: sendi plastis (IMKPeakOriented,
  ModIMK, Hysteretic, Pinching4, Steel01/02, ElasticPP, MultiLinear), pegas/link/isolator (BoucWen dll.), gap/kontak,
  damper (ViscousDamper), wrapper (MinMax).
- **Frame Section**: Elastic / Fiber (forceBeamColumn) / **Hinge** — *Automatic IMK from this section*
  (Haselton & Deierlein 2008; ν, L, n, θu di penampang; material `IMK_<section>` dibuat otomatis, juga saat Run) atau
  *Choose a material*. Dinding: MVLEM_3D atau shell berlapis ASDShellQ4 + ASDConcrete3D (zona batas 0.15 Lw).
- **Analisis**: Linear, Modal, Response Spectrum (CQC/SRSS), Nonlinear static, Pushover, Time history (NLTHA), IDA;
  Solver Settings (constraints, numberer, system, test, algorithm + fallback, Newmark/HHT/Generalized-α, sub-stepping
  adaptif). Proses paralel per PC (Analysis Options › Computer: proses & thread untuk i3/i5/i7/i9/Ryzen).
- **Model redaman NLTHA/IDA**: Rayleigh (mode i/j atau dua periode; K committed/initial/tangent; default T1 & 0,2·T1), modal damping (`ops.modalDamping`), sebanding massa / kekakuan; pegas zeroLength tanpa redaman kekakuan. Uji El Centro ×2 rangka 5 lantai: atap 0,319 m (mode 1&2) / 0,310 m (T1&0,2T1) / 0,291 m (modal).
- **Running bisa dilanjutkan**: hasil disimpan setiap case selesai; pushover/NLTHA panjang menyimpan hasil sementara
  tiap 10 menit (`ckptMin`); jendela Run menawarkan **Resume** (case nonlinear yang sudah selesai dipakai ulang bila
  model & case tidak berubah — sidik jari hash). Case yang terputus diulang dari awal.
- **Seleksi**: menu Select (Select ▸ / Deselect ▸, by properties: tipe × lantai × penampang × material × grid × grup ×
  label × beban), Story scope One/All/Similar stories, visibilitas objek (View).
- **Groups, Pier/Spandrel label, Section cuts** (gaya dijumlahkan dari `ops.eleForce` di bidang potong; static, RS,
  kombinasi, envelope nonlinear).
- **Show Tables** (Ctrl+T): pemilih tabel (MODEL DEFINITION / ANALYSIS RESULTS / DESIGN DATA), pilih load pattern,
  load case, kombinasi (MAX/MIN), *Selection only*; ±40 tabel; export Excel satu atau banyak sheet; Display Units
  (Ctrl+U: kN-m, kN-mm, N-mm, kgf-cm, tonf-m).
- **Design (pengecekan, belum desain otomatis tulangan)**: beton SNI 2847:2019 SRPMK (balok: lentur, geser + Ve dari Mpr,
  torsi; kolom: P–M–M kompatibilitas regangan, φ dari εt, pembesaran momen bila P-Δ off, Ve = 2Mpr/lu);
  baja SNI 1729:2020/AISC 360-16 (kelas B4.1, E3/E7, F2/F3/F6–F8, G2, H1-1, B1; B2 lewat P-Δ). Diverifikasi
  hitungan tangan (`test/design_hand.js`, selisih 0,00 %).
- **Post-processing**: kontur, deformasi, **mode shape**, hasil modal (T, f, partisipasi massa), status sendi
  B/IO/LS/CP/C/E, dashboard yang bisa dikustomisasi (gaya figure "Paper (clean)", template), Backbone, export Excel
  untuk setiap kurva/tabel, animasi MP4, laporan HTML/PDF, cek *strong column–weak beam*, performance point ASCE 41.
- **Menu bar** File/Edit/View/Define/Draw/Select/Assign/Analyze/Display/Design/Options/Help dengan submenu dan shortcut.
- Dialog transaksional: × / Cancel membatalkan, perubahan tersimpan hanya saat OK.

## 4. Contoh model (app/contoh)

| File | Isi |
|---|---|
| `Rangka5_SendiPlastis_IMKotomatis_PushoverSampaiCP` | Rangka 5 lantai, IMK otomatis; pushover 8 % drift: 180 sendi leleh, CP 20, C 32, E 128; semua 20 sendi dasar kolom leleh (CP); NLTHA Chi-Chi ×3 / El Centro ×2: sampai IO |
| `Rangka5_Fiber_Pushover_NLTHA` | Rangka yang sama, elemen fiber; pushover Vmax 4962 kN |
| `Gedung10_*` (5 file) | Gedung 10 lantai: shear wall MVLEM/shell × sendi IMK/fiber, dan rangka tanpa dinding (El Centro: 320 sendi leleh) |
| `Latihan_MaterialBeton_Pushover` | Kolom K400 dengan Mander / ConfinedConcrete01 / FRP |
| `Latihan_Portal3D_ShearWall_NLTHA`, `Noh2017_*` | Latihan dan validasi eksperimen |

## 5. Masalah terbuka / ide berikutnya

1. Gedung 10 lantai model A (MVLEM + sendi): pushover base shear terus naik sampai 0,94W (B, dinding sama, melunak) —
   belum diselidiki.
2. Model D (fiber + dinding shell): NLTHA berhenti di t = 2,745 s (konvergensi).
3. Uji uniaxial ViscousDamper memberi NaN (kemungkinan cara uji, bukan aplikasi).
4. Sumbu lokal pier untuk pier L/C (satu label untuk beberapa dinding) bisa tertukar — sarankan satu label per dinding.
5. Belum ada: desain tulangan otomatis (perancangan), desain dinding geser, desain pelat, label Pier pada desain,
   Display Units untuk dialog input dan grafik (baru tabel), GPC/geopolimer (ditunda pengguna), Rz di partisipasi massa.
6. Usulan berikutnya (menunggu pilihan pengguna): SFI-MVLEM-3D (interaksi geser–lentur dinding), kolom getas geser (Elwood/Pinching4), bond-slip dasar kolom (Bond_SP01), SSI (PySimple1/QzSimple1/TzSimple1), keruntuhan (element removal), BRB & friction pendulum 3D.
7. Tawaran yang belum dijawab: peringatan fl/f′c ≥ 0,08 untuk FRP; isian Cd/Ie untuk drift check SNI 1726 §7.8.6.

## 6. Cara melanjutkan di akun baru

1. Hubungkan GitHub yang sama (repo `hanfillbert/OPENSEES-STUDIO`) ke sesi Claude Code / Claude.
2. Buat project baru, salin instruksi project (bagian 1 di atas), unggah dokumen ini (+ `spesifikasi_lengkap.md` bila ada).
3. Minta Claude membaca `CHANGELOG.md` (riwayat lengkap 1.0–1.7) sebelum mengubah kode.
4. Alur uji: `python build.py && cp dist/index.html app/index.html`, uji Node di `test/`, uji GUI dengan server lokal
   (`app/studio_app.py --no-gui`, `PYTHONPATH=test/mock`), lalu push → CI OpenSees asli.
