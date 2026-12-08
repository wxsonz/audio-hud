@echo off
rem audio-hud on Windows: removes the shortcuts and the portable Node (%LOCALAPPDATA%\audio-hud).
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0install.ps1" -Uninstall
pause
