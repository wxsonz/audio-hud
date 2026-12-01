# 007 Idle draws nothing (proposed: needs the human's OK)

Status: accepted (the human, 2026-12-01: idle draws nothing; theme by fs.watch + SSE)
Date: 2026-12-01

## Context
TS-10: an idle program costs zero, no `requestAnimationFrame` loop while nothing changes. PLAN.md rule 3 today: draw each canvas only when dirty, 60 fps for moving canvases and 30 for 10 Hz tiles while visible, at most 1 fps hidden, 4 fps while idle (Spotify not playing and silent for 1.5 s), and a full redraw every second; nothing while KWin says the window is off screen. Other timers that run while idle: the page's 2 s `/theme` poll, the 100 ms lane redraw, the worker's 16 ms / 100 ms / 500 ms ticks, the server's 2 s chain poll and 15 s SSE ping.

## Choice
Keep every PLAN.md rule except the idle one, and add:
- **Page:** no frame is requested unless a canvas is dirty, a clock is running (beat grid, bar playhead, live chord, lane playhead: only while Playing) or a glide is still moving. The 4 fps idle frame and the timer-driven full redraw go. A full redraw still happens on any input, layout, theme, resize or data event. Hidden still draws at most 1 fps and only when dirty; off screen (`vis` false) still draws nothing, and pointer or focus still override. What "changes" means per canvas is written in `ui/schedule/CONTRACT.md`.
- **Spectrogram:** when the engine has been silent for 1 s (the existing gate), the worker stops posting columns and the picture holds. The next columns carry `first_hop`, so the page paints the gap as blank (`add_gap`). Before: it scrolled to blank over about 18 s.
- **Worker:** while the engine is silent and nothing differs from the last post, it posts nothing and arms no timer; the PCM stream stays open (about 0.4 % of a core, PLAN.md) so sound is noticed within one chunk.
- **Server:** no timer runs while no page is connected (chain poll, MPRIS re-read, SSE ping, KWin checks).
- **Theme:** the page no longer polls `/theme` every 2 s; the server watches the scheme directories with `fs.watch` and sends an SSE `theme` event.

## Why
This is TS-10 and PROOF-7 ("an idle program should cost zero"). It changes visible behaviour in two places the human should approve: the spectrogram holds its last picture on silence instead of scrolling to blank, and a theme change reaches the page through a file watcher instead of a poll. If rejected: keep the 4 fps idle frame in `ui/schedule` (one line) and the spectrogram scroll in `ui/audio_clock` (post columns while silent).

## Measurements
To be filled by card 45: idle (Spotify paused, HUD on screen, 10 s), CPU per thread of the renderer, GPU process, worker, server, `kwin_wayland`; before = the live copy, after = this tree; method as in PLAN.md "Performance backlog".
