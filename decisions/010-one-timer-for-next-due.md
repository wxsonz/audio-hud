# 010 One one-shot timer waits for the next due time

Status: accepted (the human approved the change, 2026-12-02; request: https://github.com/wxsonz/w_spicetify/blob/main/design/perf-handoff.md, Request 1)
Date: 2026-12-02

## Context
`ui/schedule` B2 said "a drawer not yet due stays dirty and keeps a frame requested", and B6 marks the clocks again at every frame while playing. So while music played, a frame was requested on every vsync (about 190 Hz on the human's panel) although the drawers are capped at 60 fps (moving) and 30 fps (10 Hz tiles). Docked in Spotify the HUD is an iframe on Spotify's main thread, so each wake is a lifecycle of Spotify's page (measured there: about 190 commits a second, 38 % of the main thread). The old rule in the folder, "no `setTimeout` loop", was written to keep a timer from driving redraws.

## Choice
- A frame is not requested for a drawer that is dirty but not yet due. The schedule arms ONE one-shot timer (`set_timer`, injected like `request_frame`; main passes `setTimeout`) for `LEAD_MS` (4 ms) before the earliest due time of what waits; when it fires it requests the frame. Within the last 4 ms of waiting a frame is requested at once.
- A mark that is due earlier than the armed timer re-arms it, one that is due now cancels it and requests a frame, `set_on_screen(false)` clears it. At most one timer exists and it is armed only while something is dirty or moving, so idle still costs zero (B1, decision 007: no frame, no timer).
- Caps, the hidden 1 fps rule, input wakes and `dt` are unchanged. `ui/schedule/CONTRACT.md` B2, B6 and its "Rules here" say so; PLAN.md rule 3 has one sentence.

This is not a `setTimeout` loop: the timer never draws and never re-arms itself; each one is armed by a frame or a mark that found something waiting, fires once, and only asks for a frame. The rule "no timer-driven redraw" (B8) stands.

## Why the 4 ms lead
Firing at the due time itself misses the vsync that is just after it (a timer is never early, often 1 ms late) and the draw slips a whole vsync: on a 190 Hz panel 4 vsyncs (21 ms, 47 fps) instead of 3 (15.8 ms); on a 60 Hz panel 33 ms instead of 16.7 (measured: 24 fps with a lead of 0). With a lead of 4 ms the frame lands on the first vsync at or after the due time. The price: on a fast panel the first vsync can fall inside the lead (before due), and that frame draws nothing and asks again (at most two frames per draw, about 1.5 on 190 Hz). Not tried: learning the vsync period and phase from frame times to land every frame exactly; do it if the leftover empty frames matter.

## Measurements (card 45's method, 2026-12-02)
Headless Chromium over CDP on `/` of a copy of the tree (before = HEAD f94df4b, after = HEAD plus this change), server under the golden shims (`make_shims`, `start_rig`), player Playing, the fake `pw-record` replaced by one that streams a stereo tone (220 Hz and 330 Hz with a 2 Hz swell, plus 3 kHz) in real time. 10 s to settle, then 5 s, no input. Counters injected before the page loads: calls of `requestAnimationFrame`, callbacks run, callbacks in which a canvas 2D call was made ("drew"), canvas calls, worker messages. The 190 Hz row replaces `requestAnimationFrame` with a queue that runs all callbacks together on a 190 Hz grid (headless Chromium has no 190 Hz panel); the native row is Chromium's own 60 Hz headless vsync. Software GL on a shared machine: the page's main thread is saturated (about 22 000 canvas calls a second), so the absolute rates are lower than on a GPU; compare before with after. Two to three runs each, per second:

| vsync | | frames requested (= callbacks) | of which drew | canvas calls |
|---|---|---|---|---|
| 190 Hz | before | 137 to 152 | 57 | 23 500 to 23 900 |
| 190 Hz | after | 94 to 113 | 60 | 22 100 to 24 300 |
| 60 Hz native | before | 42 to 49 | 42 | 22 600 to 24 700 |
| 60 Hz native | after | 38 to 41 | 38 | 21 600 to 22 400 |

At 60 Hz every frame draws, as before; the frames that drew are about equal at 190 Hz (57 and 60 a second, under the cap), and the frames that drew nothing fell from about 85 a second to about 35. The unit tests (`tests/ui/schedule`, fake clock, 190 Hz vsync, one fast clock-driven drawer, 5 s) give the clean case: 59 to 64 draws a second and not more frames than draws plus one; with nothing dirty over 5 s of vsyncs: one frame and no timer. Not measured: a real GPU or panel, Spotify's own main thread (the spicetify team's trace; their Request 1 re-measure goes there).
