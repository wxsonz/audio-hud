# audio-hud on Windows: the node server + an Edge app window. Close the window to stop.
#   .\audio-hud.ps1            everything that plays (WASAPI loopback)
# First time: powershell -ExecutionPolicy Bypass -File win\setup.ps1   (portable Node + hudcap.exe)
$ErrorActionPreference = 'Stop'
$dir = $PSScriptRoot
$node = Join-Path $env:LOCALAPPDATA 'audio-hud\node\node.exe'
if (-not (Test-Path $node)) { $node = 'node' }
if (-not (Test-Path (Join-Path $dir 'win\hudcap.exe'))) { throw 'run win\setup.ps1 first' }
$port = if ($env:PORT) { $env:PORT } else { '7787' }
# --watch: the server restarts itself when a server file changes; the page reconnects
$srv = Start-Process -FilePath $node -ArgumentList '--no-warnings', '--watch', 'server/main.ts' -WorkingDirectory $dir -WindowStyle Hidden -PassThru
Start-Sleep -Milliseconds 600
$edge = Join-Path ${env:ProgramFiles(x86)} 'Microsoft\Edge\Application\msedge.exe'
$profileDir = Join-Path $env:LOCALAPPDATA 'audio-hud\browser'
$q = if ($args.Count) { "?tap=$($args[0])" } else { '' }
$b = Start-Process -FilePath $edge -PassThru -ArgumentList "--app=http://127.0.0.1:$port/$q", "--user-data-dir=`"$profileDir`"",
  '--window-size=1700,300', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling',
  '--disable-direct-composition' # classic rendering, so the window clip (our slim title bar) applies on screen
$b.WaitForExit()
taskkill.exe /T /F /PID $srv.Id | Out-Null # the server and its --watch child
