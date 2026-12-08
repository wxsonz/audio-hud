@echo off
rem audio-hud on Windows: double-click to install (portable Node, hudcap.exe, Start menu + desktop shortcuts) and start.
rem No admin needed; nothing is installed system-wide. Uninstall: win\uninstall.cmd
setlocal
cd /d "%~dp0"
echo %~dp0 | findstr /i "\\AppData\\Local\\Temp\\" >nul && (
  echo This looks like it is running from inside the ZIP.
  echo Right-click the ZIP, choose "Extract All...", then double-click install.cmd in the extracted folder.
  pause
  exit /b 1
)
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0win\install.ps1"
if errorlevel 1 (
  echo.
  echo Install failed: the message above says why.
  pause
  exit /b 1
)
timeout /t 5 >nul
