# audio-hud on Windows, one-time setup (no admin, nothing installed system-wide):
#   a portable Node in %LOCALAPPDATA%\audio-hud\node, and win\hudcap.exe compiled with the C# compiler built into Windows
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue' # PowerShell 5's progress bar slows downloads to a crawl
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$base = Join-Path $env:LOCALAPPDATA 'audio-hud'
$nodeDir = Join-Path $base 'node'
New-Item -ItemType Directory -Force $base | Out-Null
$want = 26 # package.json engines
$have = if (Test-Path (Join-Path $nodeDir 'node.exe')) { [int]((& (Join-Path $nodeDir 'node.exe') --version).TrimStart('v').Split('.')[0]) } else { 0 }
if ($have -lt $want) {
  if ($have) { Remove-Item -Recurse -Force $nodeDir }
  $all = Invoke-RestMethod https://nodejs.org/dist/index.json # (PowerShell 5 pipes a JSON array as one item: enumerate it from a variable)
  $rel = $all | Where-Object {
    $_.lts -and ($_.files -contains 'win-x64-zip') -and [int]($_.version.TrimStart('v').Split('.')[0]) -ge $want } | Select-Object -First 1
  $name = "node-$($rel.version)-win-x64"
  "downloading Node $($rel.version) (portable)"
  $zip = Join-Path $env:TEMP "$name.zip"
  Invoke-WebRequest "https://nodejs.org/dist/$($rel.version)/$name.zip" -OutFile $zip -UseBasicParsing
  tar.exe -xf $zip -C $base
  Move-Item (Join-Path $base $name) $nodeDir
  Remove-Item $zip
}
"node: $(& (Join-Path $nodeDir 'node.exe') --version)"
$csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
& $csc /nologo /optimize /platform:x64 "/out:$PSScriptRoot\hudcap.exe" "$PSScriptRoot\hudcap.cs"
if ($LASTEXITCODE -ne 0) { throw 'hudcap.cs did not compile' }
'hudcap.exe: built'
