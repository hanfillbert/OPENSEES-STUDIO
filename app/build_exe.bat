@echo off
REM ==== OpenSees Studio: build a Windows app folder (dist\OpenSeesStudio\OpenSeesStudio.exe) ====
REM Requires Python 3.12 (64-bit; OpenSeesPy 3.8 for Windows is built for 3.12 only) on PATH. Run this file from the "app" folder.
python -m venv .venv
call .venv\Scripts\activate
python -m pip install --upgrade pip
pip install -r requirements.txt
REM --onedir starts faster than --onefile (each analysis re-uses the same executable)
pyinstaller --noconfirm --clean --onedir --windowed --name OpenSeesStudio --icon icon.ico --add-data "icon.ico;." ^
  --add-data "index.html;." --add-data "contoh;contoh" ^
  --collect-all openseespy --collect-all openseespywin ^
  --hidden-import webview ^
  studio_app.py
echo.
echo Selesai. Jalankan: dist\OpenSeesStudio\OpenSeesStudio.exe
pause
