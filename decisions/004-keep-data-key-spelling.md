# 004 Keys of stored and sent data keep their spelling

Status: accepted
Date: 2026-12-01

## Context
CODE-10 asks for snake_case everywhere. `t_stats` has about 90 camelCase keys (`TPmax`, `onsetRate`, `bpmRaw`, `chordScore`...). The play log's `summary` uses the same keys and is on the user's disk (`tracks.db`, and from decision 005 one file per play). The goldens pin `snapshot()` byte for byte.

## Choice
Breaks CODE-10 for property names on purpose: the style check covers declared identifiers (functions, variables, files), not object keys. `t_stats`, `t_track_summary`, `t_cols` and the old `Engine` fields keep their historical keys. New fields in new data use snake_case with units in the name (`first_hop`). Functions, variables, files and types are snake_case with no exception.

## Why
Renaming the keys would change the goldens, break every existing play file and the library percentiles, and gain nothing. The key names are a file format (FLOW-7): changing them is a migration, not a restyle. If the format is ever versioned, rename then.
