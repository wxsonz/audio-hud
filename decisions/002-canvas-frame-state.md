# 002 A tile keeps its per-frame drawing state in its own object

Status: accepted
Date: 2026-12-01

## Context
CODE-5 forbids hidden inputs and caches. A canvas renderer needs a little state between frames: the eased chord-strip widths of the functions tile, the radar trail (the canvas itself), the pulse phase, the glide copies. `draw` also needs the frame time.

## Choice
This breaks no rule in its letter, but it is the nearest to one, so it is written down:
- That state is a field of the tile object returned by `tile_*_create`, never a module-level variable.
- `draw(now_ms, dt_s)` and `cells(stats)` get time as an argument; nothing reads `performance.now()` or `Date.now()` inside a tile (checked by `no_world`).
- A tile function may be longer than 60 lines when it reads straight through (CODE-2 is a review flag, not a limit); `npm run size` prints those as notes.
- The engine, the packing functions, the schedule and every parser stay fully pure.

## Why
Redrawing from scratch every frame was tried and costs the frame rate PLAN.md measured (the radar's fade trail and the glides exist to avoid it). Keeping the state in the tile object makes it printable and testable with a fake canvas (`tests/support/ui_fakes.ts`).
