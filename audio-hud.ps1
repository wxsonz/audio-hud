# audio-hud on Windows: the node server + an Edge app window. A tray icon (right-click: Quit audio-hud) stops both.
#   .\audio-hud.ps1            everything that plays (WASAPI loopback)
#   .\audio-hud.ps1 dev        the server restarts itself when a server file changes (for developers)
#   .\audio-hud.ps1 dev heard  ... and a tap after it (the same taps as on Linux)
# A second start opens the window of the running server instead of starting another one.
# Port: PORT (default 7787; the next ten are tried if it is taken).
# First time: double-click install.cmd in its folder (portable Node, hudcap.exe, Start menu + desktop shortcuts)
$ErrorActionPreference = 'Stop'
# the shortcut runs this hidden: an error is shown in a box, not lost (and the server it started is stopped)
trap {
  if ($srv) { taskkill.exe /T /F /PID $srv.Id | Out-Null }
  if ($icon) { $icon.Visible = $false; $icon.Dispose() }
  Add-Type -AssemblyName PresentationFramework; [void][System.Windows.MessageBox]::Show("$_", 'audio-hud'); exit 1
}
$dir = $PSScriptRoot
$node = Join-Path $env:LOCALAPPDATA 'audio-hud\node\node.exe'
if (-not (Test-Path $node)) { $node = 'node' }
if (-not (Test-Path (Join-Path $dir 'win\hudcap.exe'))) { throw 'audio-hud is not set up yet: double-click install.cmd in its folder' }
$edge = @(${env:ProgramFiles(x86)}, $env:ProgramFiles, $env:LOCALAPPDATA) | ForEach-Object { Join-Path $_ 'Microsoft\Edge\Application\msedge.exe' } |
  Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $edge) { throw 'Microsoft Edge was not found (audio-hud opens its window in Edge)' }

$rest = @($args)
$dev = $false
if ($rest.Count -and $rest[0] -eq 'dev') { $dev = $true; $rest = @($rest | Select-Object -Skip 1) }
$tap = if ($rest.Count) { [string]$rest[0] } else { '' }

# 'ours' = an audio-hud server answers /theme with JSON; 'free' = nothing listens there; 'busy' = something else does
function Test-Refused($ex) {
  while ($ex) {
    if ($ex -is [System.Net.Sockets.SocketException] -and $ex.SocketErrorCode -eq 'ConnectionRefused') { return $true }
    if ($ex -is [System.Net.WebException] -and $ex.Status -eq [System.Net.WebExceptionStatus]::ConnectFailure) { return $true }
    $ex = $ex.InnerException
  }
  return $false
}
function Test-HudPort([int]$p) {
  try {
    $r = Invoke-WebRequest -Uri "http://127.0.0.1:$p/theme" -TimeoutSec 1 -UseBasicParsing
    if ($r.StatusCode -ne 200) { return 'busy' }
    $null = $r.Content | ConvertFrom-Json
    return 'ours'
  } catch {
    if (Test-Refused $_.Exception) { return 'free' }
    return 'busy'
  }
}

$base = if ($env:PORT) { [int]$env:PORT } else { 7787 }
$running = $null
$pick = $null
for ($p = $base; $p -le $base + 10; $p++) {
  $s = Test-HudPort $p
  if ($s -eq 'ours') { $running = $p; break }
  # a running audio-hud took the first free port, so none sits past one
  if ($s -eq 'free') { $pick = $p; break }
}
if ($null -eq $running -and $null -eq $pick) { throw "ports $base to $($base + 10) are all taken by other programs (set PORT to another number)" }
$port = if ($running) { $running } else { $pick }
$profileDir = Join-Path $env:LOCALAPPDATA 'audio-hud\browser'
$q = if ($tap) { "?tap=$tap" } else { '' }
$edgeArgs = @("--app=http://127.0.0.1:$port/$q",
  "--user-data-dir=`"$profileDir`"",
  '--window-size=1700,300', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling',
  '--disable-direct-composition') # classic rendering, so the window clip (our slim title bar) applies on screen

if ($running) {
  # the server is already up: show its window and leave that server running
  Start-Process -FilePath $edge -ArgumentList $edgeArgs | Out-Null
  "audio-hud is already running at http://127.0.0.1:$port/ : opened its window"
  return
}

# the server: a hidden node, with --watch only for dev
$env:PORT = "$port"
$nodeArgs = @('--no-warnings')
if ($dev) { $nodeArgs += '--watch' }
$nodeArgs += 'server/main.ts'
$srv = Start-Process -FilePath $node -ArgumentList $nodeArgs -WorkingDirectory $dir -WindowStyle Hidden -PassThru
$ready = $false
for ($i = 0; $i -lt 50 -and -not $ready; $i++) {
  if ($srv.HasExited) { break }
  Start-Sleep -Milliseconds 100
  if ((Test-HudPort $port) -eq 'ours') { $ready = $true }
}
if (-not $ready) { throw 'the audio-hud server did not start (run .\audio-hud.ps1 from a console to see its messages)' }

# the tray icon: its right-click menu quits everything
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
$state = @{ Quit = $false }
$icon = New-Object System.Windows.Forms.NotifyIcon
$icoPath = Join-Path $dir 'win\audio-hud.ico'
$icon.Icon = if (Test-Path $icoPath) { New-Object System.Drawing.Icon $icoPath } else { [System.Drawing.Icon]::ExtractAssociatedIcon((Join-Path $env:WINDIR 'System32\SndVol.exe')) }
$icon.Text = 'audio-hud'
$menu = New-Object System.Windows.Forms.ContextMenuStrip
$quitItem = $menu.Items.Add('Quit audio-hud')
$quitItem.add_Click({ $state.Quit = $true }.GetNewClosure())
$icon.ContextMenuStrip = $menu
$icon.Visible = $true

# the window: runs until it is closed or Quit is chosen; DoEvents keeps the tray menu responsive
$b = Start-Process -FilePath $edge -PassThru -ArgumentList $edgeArgs
while (-not $b.HasExited -and -not $state.Quit) {
  [System.Windows.Forms.Application]::DoEvents()
  Start-Sleep -Milliseconds 100
}
if ($state.Quit) {
  # every Edge process of this profile (the window's own processes, not only the first one)
  Get-CimInstance Win32_Process -Filter "Name = 'msedge.exe'" |
    Where-Object { $_.CommandLine -and $_.CommandLine.Contains($profileDir) } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
}
taskkill.exe /T /F /PID $srv.Id | Out-Null # the server and its --watch child
$icon.Visible = $false
$icon.Dispose()
