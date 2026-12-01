# 011 ui/main.ts and its test harness stay whole past the review flags

Status: accepted
Date: 2026-12-02

## Context
`npm run size` flags `ui/main.ts` (592 lines; the tool flags 500, the book's web flag is 800) and two long functions: `main_start` (about 320 lines) and `harness_create` in `tests/ui/main/main_harness.ts` (about 170). CODE-2 asks whether each is still one idea.

## Choice
Keep both whole. `main_start` is the wiring (SHAPE-4): it creates each owner and hands it the callbacks that reach the others (feed marks the schedule, nowplaying asks the play log, the schedule asks the layout). Its nested functions (`refresh_text`, `apply_view`, `resize_all`, `queue_layout`, `set_on_screen`, ...) are that glue and close over the owners. To pull them out, every one would need a bag of the owners passed in or a module-level holder (CODE-5), which is harder to trace than one long function. `main_browser_env` is the other half of the same idea: the real browser as one `t_main_env`. `harness_create` is the fake of that env, one door per field, plus the hands the tests use. Its closures share the logs and the clock.

## Why
CODE-2: split by idea, never by size. Each step is numbered (CODE-3), and the file reads top to bottom: the env type, the small pure helpers, the wiring, then the browser env.
