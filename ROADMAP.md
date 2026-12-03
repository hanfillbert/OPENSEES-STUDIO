# OpenSees Studio — Roadmap (mulai versi 1.8, 3 Desember 2026)

Tujuan: OpenSees Studio dapat dipakai **untuk riset** (S3: studi parametrik, fragilitas, validasi eksperimen) dan
**untuk proyek praktis** (pemodelan cepat, pengecekan SNI, laporan). Satuan tetap kN, m, s (material MPa, penampang mm);
tekan negatif di OpenSees. Setiap butir: commit kecil, uji Node + uji dengan OpenSees asli, CHANGELOG diperbarui.

Status: ✓ selesai · ▶ sedang dikerjakan · ○ antre · ◐ sebagian sudah ada (dikembangkan)
Kolom R/P: R = terutama untuk riset, P = terutama untuk proyek praktis.

## Fase A — fondasi pre/post-processor (sedang berjalan)

| # | Butir | R/P | Status |
|---|---|---|---|
| A1 | Drift SNI 1726 §7.8.6 dengan Cd, Ie, ρ dan Δa/hsx (Analysis Options) | P | ✓ 1.8 |
| A2 | Peringatan FRP fl/f′c < 0,08 (ACI 440.2R-17 §12.1) | R/P | ✓ 1.8 |
| A3 | Command Inspector: perintah OpenSees per objek + ekspor skrip .py / .tcl yang mudah dibaca | R | ▶ |
| A4 | Rigid end offset / zona kaku joint balok–kolom (`geomTransf ... -jntOffset`) | P | ○ |
| A5 | Pemeriksa model sebelum Run (mekanisme dari eigen, node lepas, massa nol, material/penampang hilang) | P | ○ |
| A6 | Fiber section viewer: tegangan/regangan semua serat per step, garis netral, leleh/crushing | R | ○ |
| A7 | Import DXF (grid, frame); Display Units untuk dialog input dan grafik | P | ○ |

## Fase B — pemodelan nonlinear lanjut

| # | Butir | R/P | Status |
|---|---|---|---|
| B1 | Dinding interaksi geser–lentur SFI-MVLEM-3D | R | ○ |
| B2 | Kolom getas geser (pegas geser Pinching4 / batas Elwood) untuk gedung lama | R/P | ○ |
| B3 | Bond-slip dasar kolom (Bond_SP01, zeroLengthSection) | R | ○ |
| B4 | SSI: pegas fondasi PySimple1 / QzSimple1 / TzSimple1 | R/P | ○ |
| B5 | BRB (truss + Steel02/SteelBRB bila tersedia) dan friction pendulum 3D | R/P | ◐ (singleFPBearing 2D-geser sudah ada) |
| B6 | Progressive collapse: skenario pelepasan kolom (GSA/UFC) dengan element removal | R/P | ○ |
| B7 | Investigasi gedung 10 lantai: base shear pushover model A terus naik; NLTHA model D berhenti di 2,745 s | R | ○ |

## Fase C — fitur riset

| # | Butir | Status |
|---|---|---|
| C1 | Rekaman gempa: amplitude scaling ke spektrum SNI 1726 (◐ sudah ada untuk satu rekaman) → suite rekaman, spectral matching, ekspor | ◐ |
| C2 | IDA → fragilitas lognormal per IO/LS/CP (◐ sudah ada) + CMR, SSF, ACMR ala FEMA P695 | ◐ |
| C3 | Sensitivitas dan Monte Carlo (f′c, fy, redaman, massa) dengan sampling LHS, banyak proses paralel | ○ |
| C4 | Scripting / batch: jalankan banyak model dari Python atau tabel Excel (studi parametrik) | ○ |
| C5 | Paket validasi benchmark (Noh 2017 sudah ada; tambah benchmark PEER/NEES yang datanya terbuka) dengan laporan selisih | ◐ |

## Fase D — fitur proyek praktis

| # | Butir | Status |
|---|---|---|
| D1 | Laporan otomatis SNI 1726: drift (Cd, Ie, ρ), stabilitas θ per lantai, ketidakberaturan torsi dan tingkat lunak | ◐ (tabel terpisah sudah ada) |
| D2 | Kasus torsi tak terduga otomatis (eksentrisitas 5 %) dan pembesaran Ax | ○ |
| D3 | Diafragma semi-kaku (pelat shell membran) per lantai sebagai alternatif rigidDiaphragm | ◐ |
| D4 | Pelat dan fondasi rakit shell + pegas Winkler | ◐ (pegas Winkler sebagian ada) |
| D5 | Retrofit: jaket beton, bracing baja, FRP; bandingkan pada model yang sama | ○ |
| D6 | Heatmap kerusakan per lantai (rotasi sendi / regangan beton terhadap waktu) | ○ |
| D7 | Staged construction (◐ sudah ada: zmax per tahap) — P-Δ selama konstruksi dan laporan | ◐ |

Tidak dikerjakan (atas permintaan pengguna): perbandingan antar-run / antar-model. Ditunda pengguna: GPC/geopolimer.

Urutan kerja: A → B (B7 di akhir fase B) → D1–D2 → C1–C2 → sisanya menurut permintaan pengguna.
