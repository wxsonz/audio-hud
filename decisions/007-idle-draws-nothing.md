# 007 Idle draws nothing (proposed: needs the human's OK)

Status: accepted (the human, 2026-12-01: idle draws nothing; theme by fs.watch + SSE)
Date: 2026-12-01

## Context
TS-10: an idle program costs zero, no `requestAnimationFrame` loop while nothing changes. PLAN.md rule 3 today: draw each canvas only when dirty, 60 fps for moving canvases and 30 for 10 Hz tiles while visible, at most 1 fps hidden, 4 fps while idle (Spotify not playing and silent for 1.5 s), and a full redraw every second; nothing while KWin says the window is off screen. Other timers that run while idle: the page's 2 s `/theme` poll, the 100 ms lane redraw, the worker's 16 ms / 100 ms / 500 ms ticks, the server's 2 s chain poll and 15 s SSE ping.

## Choice
Keep every PLAN.md rule except the idle one, and add:
- **Page:** no frame is requested unless a canvas is dirty, a clock is running (beat grid, bar playhead, live chord, lane playhead: only while Playing) or a glide is still moving. The 4 fps idle frame and the timer-driven full redraw go. A full redraw still happens on any input, layout, theme, resize or data event. Hidden still draws at most 1 fps and only when dirty; off screen (`vis` false) still draws nothing, and pointer or focus still override. What "changes" means per canvas is written in `ui/schedule/CONTRACT.md`.
- **Spectrogram:** when the engine has been silent for 1 s (the existing gate), the worker stops posting columns and the picture holds. When sound comes back, the new columns continue the held picture with no blank gap: the human chose this (card 44), so a `first_hop` jump is not painted. Before: it scrolled to blank over about 18 s. The readout's "s ago" counts columns, so across a held silence it is that much too small.
- **Worker:** while the engine is silent and nothing differs from the last post, it posts nothing and arms no timer; the PCM stream stays open (about 0.4 % of a core, PLAN.md) so sound is noticed within one chunk.
- **Server:** no timer runs while no page is connected (chain poll, MPRIS re-read, SSE ping, KWin checks).
- **Theme:** the page no longer polls `/theme` every 2 s; the server watches the scheme directories with `fs.watch` and sends an SSE `theme` event.

## Why
This is TS-10 and PROOF-7 ("an idle program should cost zero"). It changes visible behaviour in two places the human should approve: the spectrogram holds its last picture on silence instead of scrolling to blank, and a theme change reaches the page through a file watcher instead of a poll. If rejected: keep the 4 fps idle frame in `ui/schedule` (one line) and the spectrogram scroll in `ui/audio_clock` (post columns while silent).

Later: while playing, a dirty canvas that is not yet due waits on one one-shot timer instead of a frame per vsync (decision 010); idle is unchanged.

## Measurements (card 45, 2026-12-02)
Method (PROOF-7). Nothing here touches the real session: the server runs under the golden shims (`tests/golden/server_harness.ts`, `make_shims`: fake `pw-*`, `pactl`, `gdbus`, `busctl`, `easyeffects` on a PATH of their own, a temp HOME), with the player Paused and a fake `pw-record` that sends 2 s of digital silence and then holds the stream open. The page is headless Chromium (`--headless=new`, software GL) driven over the DevTools protocol on `/`; a script injected before the page loads counts: animation frames that ran, canvas 2D draw calls, messages from the worker, and SSE events. CPU is read from `/proc/<pid>/task/*/stat` (user + system ticks, 1 tick = 10 ms) per thread, summed for the page's main thread, the `DedicatedWorker` thread, the compositor and raster threads, the whole renderer, the GPU process, the browser process and the server; "programs" is the number of shim calls the server made (its `calls.log`). One row per second for 20 s after load; the table is the last 10 s. Before = the pre-migration `server.ts`, `hud.ts`, `dsp.ts`, `worker.ts` (git HEAD before card 45), same shims, same script. After = `server/main.ts` of this tree. A real desktop (KWin, a GPU) was not measured: the live copy was not run, so there is no `kwin_wayland` or real-GPU row. The counts below are what decides "nothing ticks".

Server alone, no client connected, 10 s:

| | CPU | thread wakeups | programs started |
|---|---|---|---|
| before | 6 ticks (0.6 % of a core) | 165 | 28 |
| after | 0 ticks | 0 | 0 |

Page connected, Paused and silent, 10 s after the page has settled:

| | before | after |
|---|---|---|
| animation frames | 617 (61 a second) | 0 |
| canvas draw calls | 4772 | 0 |
| worker messages to the page | 123 | 0 |
| ticks, page main thread | 51 | 1 |
| ticks, worker thread | 5 | 0 |
| ticks, compositor + raster | 24 | 0 |
| ticks, whole renderer | 86 | 1 |
| ticks, GPU process | 21 | 0 |
| ticks, browser process | 2 | 1 |
| ticks, server | 6 | 7 |
| programs started by the server | 29 | 28 |

The server rows are equal on purpose: while a page is connected the server still polls the chain every 2 s and re-reads MPRIS (each poll starts a shim). The one tick of the main thread is the page parsing the server's 5 s `now` repeat.

A page that plays and then goes quiet (a 4 s tone and 2 s of silence, delivered at once): second 1: 36 frames, 2049 canvas calls, 9 worker messages; second 2: 13 frames (the glides settling), 220 canvas calls; from second 3 on: 0 frames, 0 canvas calls, 0 worker messages. A pointer move then draws exactly 1 frame (149 canvas calls) and it settles again. No page error in any run.

Two bugs this measurement found, fixed in card 45 with a test each (before the fix the new page ran 61 frames a second while silent):
- `ui/feed` glide: silence has no slope or cutoff (NaN), and NaN to NaN counted as "still moving", so the tone group never settled. NaN staying NaN is now settled.
- `ui/nowplaying`: the server repeats `now` every 5 s and each repeat marked every canvas dirty. A repeat of a paused player (only `at` newer) now marks nothing.
