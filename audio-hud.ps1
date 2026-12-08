# audio-hud on Windows: the node server + an Edge app window. Close the window to stop.
#   .\audio-hud.ps1            everything that plays (WASAPI loopback)
# First time: double-click install.cmd (portable Node, hudcap.exe, Start menu + desktop shortcuts)
$ErrorActionPreference = 'Stop'
# the shortcut runs this hidden: an error is shown in a box, not lost
trap { Add-Type -AssemblyName PresentationFramework; [void][System.Windows.MessageBox]::Show("$_", 'audio-hud'); exit 1 }
$dir = $PSScriptRoot
$node = Join-Path $env:LOCALAPPDATA 'audio-hud\node\node.exe'
if (-not (Test-Path $node)) { $node = 'node' }
if (-not (Test-Path (Join-Path $dir 'win\hudcap.exe'))) { throw 'audio-hud is not set up yet: double-click install.cmd in its folder' }
$port = if ($env:PORT) { $env:PORT } else { '7787' }
# --watch: the server restarts itself when a server file changes; the page reconnects
$srv = Start-Process -FilePath $node -ArgumentList '--no-warnings', '--watch', 'server/main.ts' -WorkingDirectory $dir -WindowStyle Hidden -PassThru
Start-Sleep -Milliseconds 600
$edge = @(${env:ProgramFiles(x86)}, $env:ProgramFiles, $env:LOCALAPPDATA) | ForEach-Object { Join-Path $_ 'Microsoft\Edge\Application\msedge.exe' } |
  Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $edge) { throw 'Microsoft Edge was not found (audio-hud opens its window in Edge)' }
$profileDir = Join-Path $env:LOCALAPPDATA 'audio-hud\browser'
$q = if ($args.Count) { "?tap=$($args[0])" } else { '' }
$b = Start-Process -FilePath $edge -PassThru -ArgumentList "--app=http://127.0.0.1:$port/$q", "--user-data-dir=`"$profileDir`"",
  '--window-size=1700,300', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling',
  '--disable-direct-composition' # classic rendering, so the window clip (our slim title bar) applies on screen
$b.WaitForExit()
taskkill.exe /T /F /PID $srv.Id | Out-Null # the server and its --watch child
