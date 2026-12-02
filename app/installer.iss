; Inno Setup script — builds the one-file Windows installer (OpenSeesStudio-Setup.exe)
; 1) Run build_exe.bat first  2) Open this file in Inno Setup (free: jrsoftware.org)  3) Build
[Setup]
AppName=OpenSees Studio
AppVersion=1.4.1
DefaultDirName={autopf}\OpenSees Studio
DefaultGroupName=OpenSees Studio
OutputBaseFilename=OpenSeesStudio-Setup
Compression=lzma2
SolidCompression=yes
ArchitecturesInstallIn64BitMode=x64
SetupIconFile=icon.ico
UninstallDisplayIcon={app}\OpenSeesStudio.exe

[Files]
Source: "dist\OpenSeesStudio\*"; DestDir: "{app}"; Flags: recursesubdirs createallsubdirs

[Icons]
Name: "{group}\OpenSees Studio"; Filename: "{app}\OpenSeesStudio.exe"
Name: "{autodesktop}\OpenSees Studio"; Filename: "{app}\OpenSeesStudio.exe"; Tasks: desktopicon

[Tasks]
Name: "desktopicon"; Description: "Buat ikon di desktop"

[Run]
Filename: "{app}\OpenSeesStudio.exe"; Description: "Jalankan OpenSees Studio"; Flags: nowait postinstall skipifsilent
