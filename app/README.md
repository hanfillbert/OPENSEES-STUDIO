# OpenSees Studio — aplikasi desktop

Isi folder:
- `index.html`: GUI (pre/post-processor).
- `studio_app.py`: server lokal yang menjalankan OpenSeesPy dengan progress langsung.
- `build_exe.bat`, `requirements.txt`: build .exe (Windows).

## Coba tanpa build
```
pip install openseespy pywebview
python studio_app.py
```
Jendela aplikasi akan terbuka. Tanpa pywebview, aplikasi terbuka di browser default.
Tombol **Run (F5)** langsung menjalankan analisis dan menampilkan progress bar:
total, per case, dan per langkah, lengkap dengan log, perkiraan sisa waktu, dan tombol Batalkan.
Hasil dimuat otomatis ke tab Hasil.

## Build .exe
Klik dua kali `build_exe.bat`. Butuh Python **3.12** 64-bit (OpenSeesPy 3.8 untuk Windows hanya tersedia untuk Python 3.12).
Hasilnya ada di `dist\OpenSeesStudio\OpenSeesStudio.exe`.
Untuk dibagikan, salin seluruh folder `dist\OpenSeesStudio` (bisa di-zip).

## Folder kerja
`%USERPROFILE%\OpenSeesStudio\runs\<tanggal>_<model>\` berisi script `.py`, `*_results.json`, dan log setiap analisis.

## Installer satu file (opsional)
Setelah `build_exe.bat` selesai, buka `installer.iss` dengan Inno Setup (gratis) lalu klik Build.
Hasilnya `OpenSeesStudio-Setup.exe`: satu file installer berisi GUI, Python, dan OpenSeesPy,
yang membuat shortcut di Start Menu dan desktop.
