# 005 The play log is one file per play; SQLite is a rebuildable index

Status: accepted
Date: 2026-12-01

## Context
Today the log exists only in `~/.local/share/audio-hud/tracks.db` (one table). FLOW-8 and TS-9 want files as the truth, a SQLite index that can be deleted and rebuilt, and atomic writes.

## Choice
- Truth: `<data_dir>/plays/<played_at>-<safe trackid>.json`, content `t_play_record` (`{summary, lane}`), written to a temp name in `plays/` and renamed.
- Index: `<data_dir>/index.sqlite`, derived; deleted and rebuilt from the files when missing or older than the newest file.
- Migration: when `plays/` is empty and a legacy `tracks.db` exists, every row becomes a play file once. The old database is never written again and never deleted by us.
- The HTTP shapes of `/log`, `/track`, `/library` do not change (`tests/golden/data/server_play_log.json`).

## Why
A play file is plain text a person can diff, copy, back up or delete one by one; the index can never hold something the files do not. Atomic rename means a crash leaves either the old or the new file. The old on-disk pin (`server_legacy_disk.json`) is replaced by file-format tests in card 21.
