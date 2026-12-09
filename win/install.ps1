# audio-hud on Windows, everything a double-click on install.cmd does (no admin, nothing system-wide):
#   1. unblock the downloaded files  2. win\setup.ps1 (portable Node + hudcap.exe)
#   3. "audio-hud" shortcuts in the Start menu and on the desktop (and in Startup, if you say so)  4. start it
# -Uninstall removes the shortcuts and %LOCALAPPDATA%\audio-hud (this folder stays: delete it by hand)
param([switch]$Uninstall)
$ErrorActionPreference = 'Stop'
$dir = Split-Path $PSScriptRoot -Parent
$shell = New-Object -ComObject WScript.Shell
$links = @(
  (Join-Path $shell.SpecialFolders.Item('Programs') 'audio-hud.lnk'),
  (Join-Path $shell.SpecialFolders.Item('Desktop') 'audio-hud.lnk'))
$startupLink = Join-Path $shell.SpecialFolders.Item('Startup') 'audio-hud.lnk'

function New-HudShortcut([string]$path) {
  $lnk = $shell.CreateShortcut($path)
  $lnk.TargetPath = Join-Path $env:WINDIR 'System32\WindowsPowerShell\v1.0\powershell.exe'
  $lnk.Arguments = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$dir\audio-hud.ps1`""
  $lnk.WorkingDirectory = $dir
  $lnk.WindowStyle = 7 # minimised: no console flash before -WindowStyle Hidden applies
  $ico = Join-Path $dir 'win\audio-hud.ico'
  $lnk.IconLocation = if (Test-Path $ico) { "$ico,0" } else { Join-Path $env:WINDIR 'System32\SndVol.exe,0' }
  $lnk.Description = 'Spectrogram, loudness, stereo, rhythm and key of what is playing'
  $lnk.Save()
  "shortcut: $path"
}

if ($Uninstall) {
  Get-Process node -ErrorAction SilentlyContinue | Where-Object { $_.Path -like "$env:LOCALAPPDATA\audio-hud\*" } | Stop-Process -Force
  ($links + $startupLink) | Where-Object { Test-Path $_ } | Remove-Item
  $base = Join-Path $env:LOCALAPPDATA 'audio-hud'
  if (Test-Path $base) { Remove-Item -Recurse -Force $base }
  'audio-hud uninstalled (shortcuts, autostart and portable Node removed)'
  return
}

# 1. a ZIP from the web marks every file as downloaded; unmarked, they run without prompts
Get-ChildItem $dir -Recurse -File | Unblock-File

# 2. Node and hudcap.exe
& (Join-Path $PSScriptRoot 'setup.ps1')

# 3. shortcuts: a hidden PowerShell runs audio-hud.ps1, so only the HUD window shows
foreach ($path in $links) { New-HudShortcut $path }

# 3b. start with Windows: the same shortcut in the Startup folder, only if asked for
$answer = Read-Host 'Start audio-hud when you sign in? [y/N]'
if ($answer -match '^\s*y(es)?\s*$') {
  New-HudShortcut $startupLink
} elseif (Test-Path $startupLink) {
  Remove-Item $startupLink
  'autostart removed (it was on before)'
}

# 4. first run
Start-Process -FilePath $links[0]
''
'audio-hud is installed and starting. Next time: Start menu or desktop -> audio-hud.'
