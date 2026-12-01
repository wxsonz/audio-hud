# audio-hud now playing on Windows: the system media controls (SMTC, what MPRIS is on Linux), one JSON line per second.
# Prefers Spotify's session, else the current one. Runs in the user's desktop session (SMTC is per session).
$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]
function Await($op, [Type]$t) { $task = $asTask.MakeGenericMethod($t).Invoke($null, @($op)); [void]$task.Wait(-1); $task.Result }
$M = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime]
$P = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties, Windows.Media.Control, ContentType = WindowsRuntime]
$mgr = Await ($M::RequestAsync()) $M
while ($true) {
  $o = [ordered]@{ status = 'Stopped' }
  $s = $mgr.GetSessions() | Where-Object { $_.SourceAppUserModelId -match 'spotify' } | Select-Object -First 1
  if (-not $s) { $s = $mgr.GetCurrentSession() }
  if ($s) {
    $p = Await ($s.TryGetMediaPropertiesAsync()) $P
    $tl = $s.GetTimelineProperties(); $pb = $s.GetPlaybackInfo()
    $status = "$($pb.PlaybackStatus)"
    $pos = $tl.Position.TotalSeconds
    if ($status -eq 'Playing' -and $tl.LastUpdatedTime.Year -gt 2000) { $pos += ([DateTimeOffset]::Now - $tl.LastUpdatedTime).TotalSeconds }
    $o = [ordered]@{
      player = $s.SourceAppUserModelId; status = $status; trackid = "$($p.Title)|$($p.Artist)"
      title = $p.Title; artist = $p.Artist; album = $p.AlbumTitle
      length = $tl.EndTime.TotalSeconds; position = [Math]::Max(0, $pos)
    }
  }
  $o.at = [DateTimeOffset]::Now.ToUnixTimeMilliseconds()
  [Console]::Out.WriteLine(($o | ConvertTo-Json -Compress))
  [Console]::Out.Flush()
  Start-Sleep -Milliseconds 1000
}
