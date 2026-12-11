# 015 Places: windows with their own layout and look; pages reload on a new server

Status: proposed
Date: 2026-12-10

## Context
Decision 014 made the look the same in every window. Someone with a second monitor may want a window there with another arrangement and other settings, while the Spotify pane and the main window stay in step. Separately, the Spotify pane keeps running the page it loaded when it opened: a server restart with newer code went unnoticed there.

## Choice
- **A place is a name for a group of windows** (`PLACE_PATTERN`: lowercase letters, digits, dashes, at most 32). Every window starts in `main`; a window's place is the `?place=` of its URL, nothing else (the Chromium windows of one profile share localStorage, so it cannot hold the place).
- **Each place has its own layout file and look**: `main` keeps `layout.json` and `look.json`; another place uses `layout.<place>.json` and `look.<place>.json`. `GET`/`PUT /layout` and `PUT /look` take `?place=`; a bad name is a 400. The `look` event carries every place's settings (`{ <place>: settings }`), and a page reads its own.
- **Choosing a place**: `./audio-hud --place NAME` opens a window there; the menu's layout column lists the places and opens this window in another one (the URL keeps its other flags), or makes `place-N` as a copy of this place's layout file and look and goes there. The detail level and the other per-window settings stay as they were.
- **The boot event**: the server publishes `{id}`, new at every start, first in the replay. A page remembers the first id it sees; when the stream reconnects with a different one, it reloads. Its settings are saved, so nothing is lost.

## Why
Places keep 014's one-file-one-event pattern and add one query parameter, so main's files and requests are as before and the goldens do not move. A place in the URL is per window by nature. The reload makes the pane follow a restarted server without anyone touching Spotify.
