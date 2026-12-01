# Team: work cards

One card per worker task: `team/cards/NN-<folder>.md`. A worker reads `team/COMMON.md`, its card and the files the card names. Cards are disjoint by folder (each lists the only paths it may edit), so cards of one wave run in parallel.

Run order: a card starts only when the cards it depends on are merged and green. Waves are just a convenient grouping of that rule.

| Card | Folder | Model | Wave | Depends on |
|---|---|---|---|---|
| 01 | `dsp/fft` | haiku | 1 | - |
| 02 | `dsp/theory` | haiku | 1 | - |
| 03 | `server/config` | haiku | 1 | - |
| 04 | `server/exec` | haiku | 1 | - |
| 05 | `ui/format` | haiku | 1 | - |
| 06 | `ui/theme` | haiku | 1 | - |
| 07 | `ui/surface` | haiku | 1 | - |
| 08 | `ui/view` | sonnet | 1 | - |
| 09 | `ui/page` | haiku | 1 | - |
| 10 | `dsp/engine` | sonnet | 2 | 01, 02 |
| 11 | `dsp/transfer` | haiku | 2 | 01 |
| 12 | `server/http` | sonnet | 2 | - |
| 13 | `server/assets` | haiku | 2 | - |
| 14 | `server/events` | haiku | 2 | - |
| 15 | `server/kwin` | haiku | 2 | 04 |
| 16 | `server/theme` | sonnet | 2 | - |
| 17 | `server/layout` | haiku | 2 | - |
| 18 | `server/chain` | haiku | 2 | 04 |
| 19 | `server/mpris` | haiku | 2 | 04 |
| 20 | `server/capture` | haiku | 2 | 04, 18 |
| 21 | `server/tracklog` | sonnet | 2 | - |
| 22 | `server/win` | haiku | 2 | 04 |
| 23 | `ui/audio_clock` | sonnet | 2 | 10, 11 |
| 24 | `ui/feed` | sonnet | 2 | - |
| 25 | `ui/nowplaying` | sonnet | 2 | - |
| 26 | `ui/playlog` | sonnet | 2 | - |
| 27 | `ui/lane` | haiku | 2 | 05, 07 |
| 28 | `ui/spectrogram` | haiku | 2 | 05, 07, 02 |
| 29 | `ui/radar` | haiku | 2 | 07, 05 |
| 30 | `ui/tile_loudness` | haiku | 2 | 05, 07 |
| 31 | `ui/tile_rhythm` | sonnet | 2 | 05, 07 |
| 32 | `ui/tile_tone` | haiku | 2 | 05, 07 |
| 33 | `ui/tile_stereo` | haiku | 2 | 05, 07 |
| 34 | `ui/tile_harmony` | sonnet | 2 | 05, 07 |
| 35 | `ui/tile_track` | haiku | 2 | 05, 07 |
| 36 | `ui/tile_chain` | haiku | 2 | 05, 07 |
| 37 | `ui/faces` | sonnet | 2 | 05, 07, 09 |
| 38 | `ui/hover` | haiku | 2 | - |
| 39 | `ui/layout` | sonnet | 2 | 09 |
| 40 | `ui/controls` | sonnet | 2 | 05, 08, 09 |
| 41 | `ui/schedule` | sonnet | 2 | - |
| 42 | `ui/winbar` | haiku | 2 | - |
| 43 | `server/main.ts` | sonnet | 3 | 03, 04, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22 |
| 44 | `ui/main.ts` | sonnet | 3 | 05, 06, 07, 08, 09, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42 |
| 45 | `integration` | sonnet | 4 | 43, 44 |

## Model choice
- `haiku`: mechanical. Move the old code, restyle it, the goldens or the old test values are the safety net.
- `sonnet`: judgement. Splitting a state-heavy file, a new rule (idle draws nothing, files-first log), or a wiring file.

## After each card
`npm run check:folder <folder>` must pass; the worker reports as in `team/COMMON.md`. The architect (or the next card of the same wave) merges worker commits one by one; a conflict means two cards edited the same path: stop and tell the architect.
