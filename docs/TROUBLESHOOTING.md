# Troubleshooting

Find your symptom, then do what it says. For the keys, press `?` in the window.

## Nothing moves, or no sound is shown
- Check that something is playing, and that it is the app you expect.
- When nothing plays, the empty message in the top lane says what audio-hud is listening to, for example "listening to: what plays before Easy Effects". If that is not what you play, change the tap or the sources.
- On Linux, press `a` to switch the tap between before and after Easy Effects (`track` and `heard`). The `a` item only appears in the menu while the source is all apps.
- Press `f` to choose the sources: one app, several apps, or all apps but some.
- To tap what reaches the speakers from the start, run `./audio-hud heard`.

## My player is not shown
- **Linux**: audio-hud reads any MPRIS player. It prefers Spotify when Spotify is running; otherwise it uses the first player that is playing.
- **Windows**: audio-hud reads the system media controls. It prefers Spotify's session, and otherwise uses the current session.

## The window says something is missing
Run `./audio-hud check` in the folder. It lists each missing item with the command that installs it. `./install.sh` prints the same warning.

## A second window does not open
A second start does not start a second server. It opens the window of the running server. If you see no new window, the existing one is probably behind other windows or minimised. Close it to stop audio-hud, then start it again.

## The port is in use
audio-hud tries the next free port, from 7787 to 7797. If all of them are taken by other programs, it stops with a message. To use another port, set `PORT`, for example `PORT=8000 ./audio-hud`.

## Windows: "Windows protected your PC"
Windows shows this for files it does not know. Click **More info**, then **Run anyway**.

## Windows: "Microsoft Edge was not found"
audio-hud opens its window in Microsoft Edge. Install Edge, then start audio-hud again.

## Easy Effects users
audio-hud has two taps:
- **before Easy Effects** (`track`, the default): the audio as the player sends it.
- **after Easy Effects** (`heard`): the audio as it reaches the speakers, with your effects applied.

Press `a` to switch between them. The chain panel (nerd mode) only shows when Easy Effects has an active stack.

## Colours look washed out on KDE Wayland
The launcher already turns off Chromium's Wayland colour management, so you should not need to change anything. If the colours still look wrong, report it (see below) and include the diagnostics.

## Reporting a bug
1. Open the menu (right-click the window, or the ☰ button) and choose **copy diagnostics**. You can also press `D`.
2. Open a new issue at https://github.com/wxsonz/audio-hud/issues and paste the diagnostics into it.

The diagnostics include the tap, the sink, the player's state, the layout and the last errors. They leave out the track title and artist.
