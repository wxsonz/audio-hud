# audio-hud

A live visualizer for whatever music is playing: spectrogram, loudness, stereo, rhythm and key.
Made to sit under Spotify, but works with any player.

![audio-hud on test audio: spectrogram, stereo radar, loudness, rhythm, tone, balance, stereo width and harmony](docs/screenshot.png)

## Run
Linux (needs PipeWire, Node and Chromium):
```sh
./audio-hud
```
Windows (untested since the rewrite; reports welcome): download the ZIP, extract it, double-click `install.cmd`.
It fetches a portable Node, builds `win\hudcap.exe`, adds an **audio-hud** shortcut to the Start menu and desktop, and starts it.
No admin rights; nothing is installed system-wide. `win\uninstall.cmd` removes it again.

Press `?` in the window for keys. How it works: [PLAN.md](PLAN.md).

## License
[MIT](LICENSE)
