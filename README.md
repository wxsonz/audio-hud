# audio-hud

A live visualizer for whatever music is playing: spectrogram, loudness, stereo, rhythm and key.
Made to sit under Spotify, but works with any player.

![audio-hud on test audio: spectrogram, stereo radar, loudness, rhythm, tone, balance, stereo width and harmony](docs/screenshot.png)

## Run
Linux (needs PipeWire, Node and Chromium):
```sh
./audio-hud
```
Windows (untested since the rewrite; reports welcome):
```
powershell -ExecutionPolicy Bypass -File win\setup.ps1   # first time only
.\audio-hud.ps1
```

Press `?` in the window for keys. How it works: [PLAN.md](PLAN.md).

## License
[MIT](LICENSE)
