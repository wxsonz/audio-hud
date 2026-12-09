# 013 The update check is a server folder; the lane's status is pure

Status: accepted
Date: 2026-12-09

## Context
The page should say when a newer release exists, and say in words what is wrong with the capture (no audio, no device, no player). The app makes no network call from the page, and the server owns the only `/events` stream.

## Choice
- **`server/update/` asks GitHub, `ui/update/` shows the link.** The server checks the latest release at most once a day, and only while a page is connected (on each connect, gated by the day). The result is the SSE event `update` (`{version, url}`), sent only when newer, and replayed to later clients like the other events. The network and the file are passed in (`update_start` deps); the real edges are `update_io.ts`.
- **Opt-out in two places.** The env `AUDIO_HUD_NO_UPDATE_CHECK=1` (read only in `server/config`) turns the check off for the whole server. The menu item `check for updates: on/off` (audio column) is a page setting in the page's store (`update_check`); the page tells the server with `POST /update` at start and on each change. The page never fetches.
- **The lane status is a pure function of what the page knows.** `ui/lane/lane_status.ts` reads the worker's stream state, the chain, the player and the sources. No new server field was needed. It is written to its own element `#laneS` through `page_set_status`, which writes only when the text or level changed.
- **The favicon is `data/icon.svg`**, served unchanged at `GET /icon.svg` by `server/assets`.

## Why
The check needs a clock, a file and the network, so it lives in the server with the rest of the I/O, and tests never reach GitHub (the golden harness sets `AUDIO_HUD_NO_UPDATE_CHECK=1`). A once-a-day attempt is remembered even when the network fails, so an offline machine is not asked at every connect. The status uses existing facts, so the event shapes of the goldens stay the same.
