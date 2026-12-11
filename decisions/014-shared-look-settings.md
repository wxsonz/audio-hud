# 014 The look settings are shared by every window, through the server

Status: proposed
Date: 2026-12-10

## Context
The page runs in two places at once: the Chromium app window and the pane inside Spotify (Spicetify). Each kept every setting in its own localStorage, and the two browsers do not share it, so the same server showed two different spectrogram palettes. The layout was already shared, because it lives in a server file.

## Choice
- **Six store keys are the look**: `palette.ghostty`, `palette.app`, `palette.even`, `tilt`, `gain`, `smooth` (`LOOK_KEYS` in `shared/look_json.ts`). The rest stays per window: the detail level, depths, focus, the tap, the first-run tip, the update check.
- **`server/look/` keeps them** in `<conf_dir>/look.json`. `PUT /look` merges a page's look keys over the file (unknown keys and long values dropped) and publishes the result as the SSE event `look`, replayed to pages that connect later like the other events.
- **`ui/look/` wraps the page's store.** A write that changes a look key sends every look key the page has. A `look` event writes the keys that differ into the page's store directly (never sent back, so there is no echo) and asks the owners to read again: `theme.reload_look()`, `view.reload_look()`, then the smoothing is put in force and the canvases repaint. localStorage still holds the values, so a page that starts before the server answers looks as it did last time.
- **The server wins on connect.** A window that opens gets the saved look in the replay, over its own.
- **Start-up writes no look key.** The smoothing in force is applied without saving it, so a fresh window cannot overwrite the shared look before its replay arrives.

## Why
One file and one event follow the layout's pattern (server file, page's content) and the events' pattern (latest replayed on connect). The look keys keep the spelling the store already uses, so the owners did not change how they save; they only gained a way to read again.
