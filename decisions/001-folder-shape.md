# 001 Folders: server/, ui/, dsp/, shared/, lib/, tests mirrored

Status: accepted
Date: 2026-12-01

## Context
Four flat files (`server.ts` 563 lines, `dsp.ts` 1383, `hud.ts` 2084, `worker.ts` 108) and no top. `hud.ts` both draws and handles input, with 68 module-level `let`s that every function reads (TS-2 asks for a split near 800 lines). `dsp.ts` must run in the browser worker and under `node --test`.

## Choice
- `server/<job>/` and `ui/<job>/` as TS-2 says, plus two top-level folders the book allows: `dsp/` (the pure core, SHAPE-5) and `lib/` (generic helpers, SHAPE-1). `shared/` holds every type and table that crosses a folder or a process (SHAPE-4). `tests/<folder path>/` mirrors the tree.
- `dsp/` is not under `ui/` because the server tests and the worker import it too; it imports nothing from the other areas (a check enforces it).
- The worker lives in `ui/audio_clock/` (it is the page's thread, not DSP): only `worker_entry.ts` touches `self`.
- The page is split by what it owns, not by size: one folder per owner of state (`feed`, `nowplaying`, `playlog`, `view`, `layout`, `theme`, `surface`, `lane`, `spectrogram`, `radar`), one per tile group (`tile_*`), and the small shells (`controls`, `hover`, `faces`, `schedule`, `winbar`, `page`). Tiles read through the views of `shared/ui_context.ts`, so no tile imports another folder's code (SHAPE-3).
- The wiring files are `server/main.ts` and `ui/main.ts`: flat lists, no logic.

## Why
Each state that `hud.ts` kept in a global now has one writing folder (FLOW-1) and a read view. The tile folders can be written in parallel because they only meet through `shared/`. Sizes: the biggest planned folder is `dsp/engine` (about 840 lines in files of 150-250); everything else is under 450.
