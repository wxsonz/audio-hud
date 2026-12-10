# audio-hud

A live visualizer for whatever music is playing: spectrogram, loudness, stereo, rhythm and key.
It sits under Spotify, and works with any player.

![audio-hud on test audio](docs/screenshot.png)

## Run

**Linux.** Needs Node 26 or newer, PipeWire, D-Bus and a Chromium-family browser.

```sh
./audio-hud              # the window, tapping the track
./audio-hud check        # list what is missing, then exit
./install.sh             # add it to the app menu
```

**Windows.** Download the ZIP from the [Releases page](https://github.com/wxsonz/audio-hud/releases),
extract it and double-click `install.cmd`. Not tested since the rewrite.

Hover over anything to see what it means, and press `?` for the keys. Everything runs on your machine.

Every module, the keys and the developer notes: [docs/GUIDE.md](docs/GUIDE.md).
Problems: [docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md).

## License
[MIT](LICENSE)
